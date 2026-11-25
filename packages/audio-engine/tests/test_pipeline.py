from pathlib import Path

import numpy as np
import pytest

from zema_audio import pipeline
from zema_audio.synthetic import harmonic_tone, melody, wav_bytes

SR = 22050
NOTES = [(0.3, 0.6, 220.0), (0.9, 0.6, 246.94), (1.5, 0.8, 277.18), (2.8, 1.0, 246.94)]


def write(tmp_path: Path, data: bytes, name: str = "x.bin") -> Path:
    p = tmp_path / name
    p.write_bytes(data)
    return p


@pytest.mark.parametrize("fmt", ["WAV", "FLAC", "OGG", "MP3"])
def test_sniff_and_decode_formats(tmp_path: Path, fmt: str) -> None:
    data = wav_bytes(melody(NOTES, SR), SR, fmt)
    assert pipeline.sniff_format(data[:16]) == {"WAV": "wav", "FLAC": "flac", "OGG": "ogg", "MP3": "mp3"}[fmt]
    d = pipeline.decode(write(tmp_path, data), sample_rate=16000, channels=1, max_duration_s=60)
    assert d.samples.shape[0] == 1
    assert abs(d.duration_s - 4.1) < 0.15


def test_rejects_non_audio_and_too_long(tmp_path: Path) -> None:
    assert pipeline.sniff_format(b"%PDF-1.7 hello") is None
    with pytest.raises(pipeline.MediaError):
        pipeline.decode(
            write(tmp_path, b"RIFF\x00\x00\x00\x00WAVEgarbage" * 10),
            sample_rate=16000,
            channels=1,
            max_duration_s=60,
        )
    long_tone = wav_bytes(harmonic_tone(220, 8000, 12.0), 8000)
    with pytest.raises(pipeline.MediaError, match="limit"):
        pipeline.decode(write(tmp_path, long_tone), sample_rate=16000, channels=1, max_duration_s=5)


def test_analysis_extracts_melody_phrases_and_reports_reliability(tmp_path: Path) -> None:
    d = pipeline.decode(
        write(tmp_path, wav_bytes(melody(NOTES, SR, vibrato_cents=15), SR)),
        sample_rate=16000,
        channels=1,
        max_duration_s=60,
    )
    r = pipeline.analyze(d.samples[0], lyric_lines=["ቅዱስ", "ቅዱስ ቅዱስ"])
    m = r.melody
    assert m["schema"] == "zema.reference-melody/1"
    assert m["hop"] == pytest.approx(0.01)
    voiced = [h for h in m["hz"] if h]
    assert len(voiced) > 200
    # Two phrases separated by the 0.5 s rest.
    assert r.report["phrases"] == 2
    assert r.report["texture"]["label"] == "likely-monophonic"
    assert r.reliable is True
    assert r.report["verification"] == "automatic-unverified"
    # Pitch of the first note ≈ 220 Hz.
    first = [h for h in m["hz"][35:85] if h]
    assert abs(1200 * np.log2(np.median(first) / 220)) < 15
    assert len(m["lyrics"]) == 2 and r.report["lyric_timing"] == "auto-suggested"
    assert len(r.waveform["min"]) == r.waveform["bins"]


def test_polyphonic_mix_is_not_marked_reliable(tmp_path: Path) -> None:
    chord = (
        melody([(0.2, 3.0, 220.0)], SR) + melody([(0.2, 3.0, 277.18)], SR) + melody([(0.2, 3.0, 329.63)], SR)
    )
    d = pipeline.decode(
        write(tmp_path, wav_bytes(chord / 3, SR)), sample_rate=16000, channels=1, max_duration_s=60
    )
    r = pipeline.analyze(d.samples[0])
    assert r.reliable is False
    assert r.report["recommendation"]


def test_noise_is_difficult_and_unreliable() -> None:
    rng = np.random.default_rng(1)
    r = pipeline.analyze((rng.standard_normal(16000 * 3) * 0.1).astype(np.float32))
    assert r.reliable is False
    assert r.report["texture"]["label"] in {"difficult", "likely-polyphonic"}


def test_config_hash_is_stable() -> None:
    assert pipeline.config_hash(pipeline.analysis_config()) == pipeline.config_hash(
        pipeline.analysis_config()
    )
