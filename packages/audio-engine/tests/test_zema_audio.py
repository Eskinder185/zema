import numpy as np
import pytest

from zema_audio import PYIN_ALGORITHM, basic_stats, estimate_f0, harmonic_tone, sine


def test_basic_stats_full_scale_sine() -> None:
    stats = basic_stats(sine(1000, 48000, 1.0, amplitude=1.0), 48000)
    assert stats.duration_s == pytest.approx(1.0)
    assert stats.rms_dbfs == pytest.approx(-3.01, abs=0.05)
    assert stats.peak_dbfs == pytest.approx(0.0, abs=0.01)


def test_basic_stats_silence_and_empty() -> None:
    assert basic_stats(np.zeros(100, dtype=np.float32), 16000).rms_dbfs == -120.0
    assert basic_stats(np.zeros(0, dtype=np.float32), 16000).duration_s == 0.0


def test_basic_stats_rejects_stereo() -> None:
    with pytest.raises(ValueError, match="mono"):
        basic_stats(np.zeros((2, 10), dtype=np.float32), 16000)


@pytest.mark.parametrize("freq", [110.0, 220.0, 440.0])
def test_pyin_recovers_fundamental_of_harmonic_tone(freq: float) -> None:
    sr = 22050
    track = estimate_f0(harmonic_tone(freq, sr, 1.0), sr)
    median = track.median_f0()
    assert median is not None
    assert abs(median - freq) / freq < 0.01
    assert track.voiced_ratio > 0.8
    assert track.algorithm == PYIN_ALGORITHM
    # Timebase: frame times derive from the hop size and sample rate.
    assert track.times[1] - track.times[0] == pytest.approx(256 / sr)


def test_pyin_reports_silence_as_unvoiced() -> None:
    track = estimate_f0(np.zeros(22050, dtype=np.float32), 22050)
    assert track.median_f0() is None
    assert track.voiced_ratio == 0.0
