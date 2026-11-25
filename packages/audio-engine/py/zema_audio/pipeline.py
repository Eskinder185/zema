"""Reference-recording analysis pipeline (pure functions; the worker adds I/O, progress and storage).

Analysis format (documented in AUDIO_ENGINE_SPEC.md §10): mono float32 at 16 kHz;
contour hop 160 samples = exactly 10 ms. Times are seconds from the first sample.
Decoding uses PyAV (bundled FFmpeg libraries) in-process — no shell, no external
binary — with hard limits on duration and decoded sample count.
"""

from __future__ import annotations

import hashlib
import io
import itertools
import math
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import av
import librosa
import numpy as np
import soundfile as sf
from numpy.typing import NDArray

ANALYSIS_SR = 16000
HOP = 160  # 10 ms
FRAME = 1024
PIPELINE_VERSION = "1.0.0"
MELODY_SCHEMA = "zema.reference-melody/1"
ACCEPTED_FORMATS = {"wav", "mp3", "flac", "ogg", "m4a", "webm"}


class MediaError(ValueError):
    """The file is not decodable audio within the configured limits."""


# --------------------------------------------------------------------- sniffing


def sniff_format(head: bytes) -> str | None:
    """Identify the container from magic bytes (never trust the filename or client MIME type)."""
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "wav"
    if head[:4] == b"fLaC":
        return "flac"
    if head[:4] == b"OggS":
        return "ogg"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    if head[4:8] == b"ftyp":
        return "m4a"
    if head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "mp3"
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# --------------------------------------------------------------------- decoding


@dataclass(frozen=True)
class Decoded:
    samples: NDArray[np.float32]  # (channels, n) float32
    sample_rate: int
    source_sample_rate: int
    source_channels: int
    codec: str
    container: str
    duration_s: float


def decode(path: Path, *, sample_rate: int, channels: int, max_duration_s: float) -> Decoded:
    """Decode the first audio stream, resampled, refusing files longer than ``max_duration_s``."""
    try:
        container = av.open(str(path), mode="r")
    except (av.error.FFmpegError, OSError) as exc:
        raise MediaError("File could not be opened as audio") from exc
    with container:
        streams = [s for s in container.streams if s.type == "audio"]
        if not streams:
            raise MediaError("No audio stream found")
        stream = streams[0]
        if container.duration is not None and container.duration / 1_000_000 > max_duration_s + 1:
            raise MediaError(f"Audio is longer than the {max_duration_s:.0f} s limit")
        layout = "mono" if channels == 1 else "stereo"
        resampler = av.AudioResampler(format="flt", layout=layout, rate=sample_rate)
        max_samples = int((max_duration_s + 1) * sample_rate)
        chunks: list[NDArray[np.float32]] = []
        total = 0
        try:
            for frame in container.decode(stream):
                if not isinstance(frame, av.AudioFrame):
                    continue
                for out in resampler.resample(frame):
                    arr = out.to_ndarray().reshape(channels, -1).astype(np.float32)
                    chunks.append(arr)
                    total += arr.shape[1]
                    if total > max_samples:  # bounded decompression
                        raise MediaError(f"Audio is longer than the {max_duration_s:.0f} s limit")
            for out in resampler.resample(None):
                chunks.append(out.to_ndarray().reshape(channels, -1).astype(np.float32))
        except av.error.FFmpegError as exc:
            raise MediaError("Audio data is corrupt or unsupported") from exc
        if not chunks:
            raise MediaError("Audio stream is empty")
        samples = np.concatenate(chunks, axis=1)
        if samples.shape[1] < sample_rate * 0.5:
            raise MediaError("Audio is shorter than 0.5 s")
        return Decoded(
            samples=samples,
            sample_rate=sample_rate,
            source_sample_rate=int(getattr(stream.codec_context, "sample_rate", 0) or 0),
            source_channels=int(getattr(stream.codec_context, "channels", 0) or 0),
            codec=str(stream.codec_context.name),
            container=str(container.format.name),
            duration_s=samples.shape[1] / sample_rate,
        )


def encode_playback_mp3(decoded: Decoded) -> bytes:
    """Universal browser playback derivative (MP3, 44.1 kHz)."""
    buf = io.BytesIO()
    data = np.clip(decoded.samples.T, -1.0, 1.0)
    sf.write(buf, data, decoded.sample_rate, format="MP3", subtype="MPEG_LAYER_III")
    return buf.getvalue()


# --------------------------------------------------------------------- analysis


@dataclass
class QualityReport:
    rms_dbfs: float
    peak_dbfs: float
    clipped_ratio: float
    noise_floor_dbfs: float
    signal_level_dbfs: float
    snr_db: float
    silence_ratio: float
    issues: list[str] = field(default_factory=list)


def _db(x: float) -> float:
    return -120.0 if x <= 1e-6 else max(-120.0, 20 * math.log10(x))


def quality(y: NDArray[np.float32]) -> QualityReport:
    frame_rms = librosa.feature.rms(y=y, frame_length=FRAME, hop_length=HOP)[0]
    db = np.array([_db(float(v)) for v in frame_rms])
    noise = float(np.percentile(db, 10))
    signal = float(np.percentile(db, 90))
    peak = float(np.max(np.abs(y))) if y.size else 0.0
    clipped = float(np.mean(np.abs(y) >= 0.999)) if y.size else 0.0
    report = QualityReport(
        rms_dbfs=_db(float(np.sqrt(np.mean(y.astype(np.float64) ** 2)))),
        peak_dbfs=_db(peak),
        clipped_ratio=clipped,
        noise_floor_dbfs=noise,
        signal_level_dbfs=signal,
        snr_db=signal - noise,
        silence_ratio=float(np.mean(db < max(-60.0, noise + 6))),
    )
    if signal < -45:
        report.issues.append("very-quiet")
    if clipped > 0.001:
        report.issues.append("clipping")
    if report.snr_db < 15:
        report.issues.append("noisy")
    return report


@dataclass
class Contour:
    hz: list[float | None]
    confidence: list[float]
    voiced_ratio: float
    mean_voiced_probability: float


def extract_contour(y: NDArray[np.float32], fmin: float = 60.0, fmax: float = 1100.0) -> Contour:
    f0, voiced, prob = librosa.pyin(
        y, fmin=fmin, fmax=fmax, sr=ANALYSIS_SR, frame_length=FRAME, hop_length=HOP, center=True
    )
    hz: list[float | None] = [
        round(float(v), 2) if (ok and not math.isnan(v)) else None for v, ok in zip(f0, voiced, strict=True)
    ]
    conf = [round(float(p), 3) for p in prob]
    voiced_probs = [p for p, h in zip(conf, hz, strict=True) if h is not None]
    return Contour(
        hz=hz,
        confidence=conf,
        voiced_ratio=float(np.mean([h is not None for h in hz])) if hz else 0.0,
        mean_voiced_probability=float(np.mean(voiced_probs)) if voiced_probs else 0.0,
    )


def classify_texture(y: NDArray[np.float32], contour: Contour) -> dict[str, Any]:
    """Heuristic: likely-monophonic / likely-polyphonic / difficult. Reported, never hidden."""
    chroma = librosa.feature.chroma_stft(y=y, sr=ANALYSIS_SR, n_fft=2048, hop_length=HOP * 4)
    norm = chroma / (chroma.max(axis=0, keepdims=True) + 1e-9)
    active_bins = float(np.median((norm > 0.5).sum(axis=0)))
    voiced = [h for h in contour.hz if h is not None]
    jumps = [abs(1200 * math.log2(b / a)) for a, b in itertools.pairwise(voiced) if a and b]
    median_jump = float(np.median(jumps)) if jumps else 0.0
    flatness = float(np.median(librosa.feature.spectral_flatness(y=y, n_fft=2048, hop_length=HOP * 4)))
    if contour.voiced_ratio < 0.1 or contour.mean_voiced_probability < 0.35:
        label = "difficult"
    elif active_bins >= 3.5 or (median_jump > 60 and contour.mean_voiced_probability < 0.6):
        label = "likely-polyphonic"
    elif contour.mean_voiced_probability >= 0.55 and median_jump <= 40:
        label = "likely-monophonic"
    else:
        label = "difficult"
    return {
        "label": label,
        "active_chroma_bins": active_bins,
        "median_frame_jump_cents": round(median_jump, 1),
        "spectral_flatness": round(flatness, 4),
        "voiced_ratio": round(contour.voiced_ratio, 3),
        "mean_voiced_probability": round(contour.mean_voiced_probability, 3),
    }


def phrases(
    hz: list[float | None], hop_s: float, min_gap: float = 0.3, min_len: float = 0.25
) -> list[dict[str, float]]:
    out: list[dict[str, float]] = []
    start = last = -1
    for i, h in enumerate(hz):
        if h is None:
            continue
        if start < 0:
            start = i
        elif (i - last) * hop_s >= min_gap:
            if (last - start + 1) * hop_s >= min_len:
                out.append({"start": round(start * hop_s, 3), "end": round((last + 1) * hop_s, 3)})
            start = i
        last = i
    if start >= 0 and (last - start + 1) * hop_s >= min_len:
        out.append({"start": round(start * hop_s, 3), "end": round((last + 1) * hop_s, 3)})
    return out


def note_events(
    hz: list[float | None], hop_s: float, tolerance_cents: float = 35, min_len: float = 0.12
) -> list[dict[str, float]]:
    """Candidate stable-pitch events (not a claim of discrete notes; ornaments stay in the contour)."""
    out: list[dict[str, float]] = []
    i = 0
    n = len(hz)
    while i < n:
        if hz[i] is None:
            i += 1
            continue
        j = i
        ref = hz[i]
        assert ref is not None
        while j + 1 < n:
            nxt = hz[j + 1]
            if nxt is None or abs(1200 * math.log2(nxt / ref)) > tolerance_cents:
                break
            j += 1
        if (j - i + 1) * hop_s >= min_len:
            seg = [h for h in hz[i : j + 1] if h is not None]
            out.append(
                {
                    "start": round(i * hop_s, 3),
                    "end": round((j + 1) * hop_s, 3),
                    "hz": round(float(np.median(seg)), 2),
                }
            )
        i = j + 1
    return out


def tempo(y: NDArray[np.float32]) -> dict[str, Any]:
    env = librosa.onset.onset_strength(y=y, sr=ANALYSIS_SR, hop_length=HOP)
    bpm, beats = librosa.beat.beat_track(onset_envelope=env, sr=ANALYSIS_SR, hop_length=HOP)
    beat_times = librosa.frames_to_time(beats, sr=ANALYSIS_SR, hop_length=HOP)
    bpm_value = float(np.atleast_1d(bpm)[0])
    # Rhythmic clarity: mean onset strength at beats relative to overall.
    clarity = float(np.mean(env[beats]) / (np.mean(env) + 1e-9)) if len(beats) else 0.0
    return {
        "bpm": round(bpm_value, 1),
        "beats": [round(float(t), 3) for t in beat_times],
        "clarity": round(clarity, 2),
    }


def waveform_peaks(y: NDArray[np.float32], bins: int = 1200) -> dict[str, Any]:
    n = len(y)
    edges = np.linspace(0, n, bins + 1, dtype=int)
    mins = [round(float(y[a:b].min()), 3) if b > a else 0.0 for a, b in itertools.pairwise(edges)]
    maxs = [round(float(y[a:b].max()), 3) if b > a else 0.0 for a, b in itertools.pairwise(edges)]
    return {"bins": bins, "duration_s": n / ANALYSIS_SR, "min": mins, "max": maxs}


def suggest_lyric_timing(lines: list[str], phrase_list: list[dict[str, float]]) -> list[dict[str, Any]]:
    """Rough, clearly-marked suggestion: distribute lyric lines across detected phrases in order."""
    if not lines or not phrase_list:
        return []
    out = []
    for k, line in enumerate(lines):
        a = phrase_list[min(len(phrase_list) - 1, math.floor(k * len(phrase_list) / len(lines)))]
        out.append({"id": f"l{k + 1}", "start": a["start"], "end": a["end"], "text": line, "suggested": True})
    return out


def analysis_config(fmin: float = 60.0, fmax: float = 1100.0) -> dict[str, Any]:
    return {
        "pipeline": PIPELINE_VERSION,
        "analysis_sr": ANALYSIS_SR,
        "hop": HOP,
        "frame": FRAME,
        "pitch": {"algorithm": "zema.pyin", "version": "1.0.0", "fmin": fmin, "fmax": fmax},
        "librosa": librosa.__version__ if hasattr(librosa, "__version__") else "unknown",
    }


def config_hash(config: dict[str, Any]) -> str:
    import json

    return hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()[:16]


@dataclass
class AnalysisResult:
    melody: dict[str, Any]
    report: dict[str, Any]
    waveform: dict[str, Any]
    reliable: bool


def analyze(
    y: NDArray[np.float32],
    *,
    lyric_lines: list[str] | None = None,
    progress: Callable[[int, str], None] = lambda _p, _s: None,
    check_cancelled: Callable[[], None] = lambda: None,
) -> AnalysisResult:
    hop_s = HOP / ANALYSIS_SR
    progress(30, "quality")
    q = quality(y)
    check_cancelled()
    progress(40, "pitch")
    contour = extract_contour(y)
    check_cancelled()
    progress(65, "texture")
    texture = classify_texture(y, contour)
    progress(72, "phrases")
    phrase_list = phrases(contour.hz, hop_s)
    notes = note_events(contour.hz, hop_s)
    check_cancelled()
    progress(80, "rhythm")
    rhythm = tempo(y)
    progress(85, "waveform")
    wave = waveform_peaks(y)
    voiced = sorted(h for h in contour.hz if h is not None)

    def midi(h: float) -> float:
        return round(69 + 12 * math.log2(h / 440), 2)

    melody_range = (
        {
            "low_midi": midi(voiced[int(0.05 * (len(voiced) - 1))]),
            "high_midi": midi(voiced[int(0.95 * (len(voiced) - 1))]),
            "median_midi": midi(voiced[len(voiced) // 2]),
        }
        if voiced
        else None
    )
    reliable = (
        texture["label"] == "likely-monophonic"
        and contour.voiced_ratio >= 0.2
        and len(phrase_list) >= 1
        and "clipping" not in q.issues
    )
    lyrics = suggest_lyric_timing(lyric_lines or [], phrase_list)
    melody = {
        "schema": MELODY_SCHEMA,
        "hop": hop_s,
        "hz": contour.hz,
        "confidence": contour.confidence,
        "regions": [{"id": f"p{k + 1}", "kind": "phrase", **p} for k, p in enumerate(phrase_list)],
        "lyrics": [
            {"id": ly["id"], "start": ly["start"], "end": ly["end"], "text": {"am": ly["text"]}}
            for ly in lyrics
        ],
        "source": {"kind": "extracted", "algorithm": "zema.pyin@1.0.0"},
        "notes": notes,
    }
    report = {
        "pipeline_version": PIPELINE_VERSION,
        "quality": asdict(q),
        "texture": texture,
        "phrases": len(phrase_list),
        "note_events": len(notes),
        "rhythm": rhythm,
        "melody_range": melody_range,
        "reliable_for_scoring": reliable,
        "verification": "automatic-unverified",
        "lyric_timing": "auto-suggested" if lyrics else "none",
        "separation": {"available": False, "reason": "No source-separation provider configured"},
        "recommendation": None
        if reliable
        else "Automatic melody extraction is not reliable for this recording. It remains playable; "
        "for scored practice import a clean solo-vocal recording or correct the melody in the editor.",
    }
    return AnalysisResult(melody=melody, report=report, waveform=wave, reliable=reliable)
