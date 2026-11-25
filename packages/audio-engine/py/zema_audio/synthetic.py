"""Deterministic synthetic signals for tests and worker self-checks."""

import numpy as np
from numpy.typing import NDArray


def sine(
    frequency_hz: float, sample_rate: int, duration_s: float, amplitude: float = 0.5
) -> NDArray[np.float32]:
    n = round(sample_rate * duration_s)
    t = np.arange(n, dtype=np.float64) / sample_rate
    return (amplitude * np.sin(2 * np.pi * frequency_hz * t)).astype(np.float32)


def harmonic_tone(
    frequency_hz: float,
    sample_rate: int,
    duration_s: float,
    harmonics: int = 6,
    amplitude: float = 0.5,
) -> NDArray[np.float32]:
    """Voice-like tone with 1/h harmonic decay (closer to sung vowels than a sine)."""
    n = round(sample_rate * duration_s)
    t = np.arange(n, dtype=np.float64) / sample_rate
    out = np.zeros(n, dtype=np.float64)
    norm = sum(1.0 / h for h in range(1, harmonics + 1))
    for h in range(1, harmonics + 1):
        if frequency_hz * h >= sample_rate / 2:
            break
        out += (1.0 / h) * np.sin(2 * np.pi * frequency_hz * h * t)
    return (amplitude * out / norm).astype(np.float32)


def melody(
    notes: list[tuple[float, float, float | None]],
    sample_rate: int,
    vibrato_cents: float = 0.0,
    harmonics: int = 6,
    amplitude: float = 0.4,
    tail_s: float = 0.3,
) -> NDArray[np.float32]:
    """Voice-like melody from (start_s, duration_s, hz|None) notes with soft attack/release."""
    end = max((s + d for s, d, _ in notes), default=0.0) + tail_s
    out = np.zeros(int(end * sample_rate), dtype=np.float64)
    norm = sum(1.0 / h for h in range(1, harmonics + 1))
    for start, dur, hz in notes:
        if hz is None:
            continue
        n = int(dur * sample_rate)
        t = np.arange(n) / sample_rate
        f = hz * 2 ** (vibrato_cents * np.sin(2 * np.pi * 5.5 * t) / 1200)
        phase = 2 * np.pi * np.cumsum(f) / sample_rate
        tone = sum((1.0 / h) * np.sin(h * phase) for h in range(1, harmonics + 1) if hz * h < sample_rate / 2)
        env = np.minimum(1.0, np.minimum(t / 0.03, (dur - t) / 0.05)).clip(0, 1)
        i0 = int(start * sample_rate)
        out[i0 : i0 + n] += amplitude * env * tone / norm
    return out.astype(np.float32)


def wav_bytes(y: NDArray[np.float32], sample_rate: int, fmt: str = "WAV") -> bytes:
    import io

    import soundfile as sf

    buf = io.BytesIO()
    subtype = {"WAV": "PCM_16", "FLAC": "PCM_16", "OGG": "VORBIS", "MP3": "MPEG_LAYER_III"}[fmt]
    sf.write(buf, y, sample_rate, format=fmt, subtype=subtype)
    return buf.getvalue()
