"""Offline analysis primitives used by the worker."""

from dataclasses import dataclass, field

import librosa
import numpy as np
from numpy.typing import NDArray

DBFS_FLOOR = -120.0
CLIP_THRESHOLD = 0.999


@dataclass(frozen=True)
class AlgorithmRef:
    id: str
    version: str


#: Version is bumped whenever parameters or post-processing change, so stored
#: reference contours remain attributable to the exact algorithm that made them.
PYIN_ALGORITHM = AlgorithmRef(id="zema.pyin", version="1.0.0")


def _to_dbfs(value: float) -> float:
    return DBFS_FLOOR if value <= 0 else max(DBFS_FLOOR, 20.0 * float(np.log10(value)))


@dataclass(frozen=True)
class BasicStats:
    duration_s: float
    sample_rate: int
    rms_dbfs: float
    peak_dbfs: float
    clipped_ratio: float


def basic_stats(y: NDArray[np.floating], sample_rate: int) -> BasicStats:
    if y.ndim != 1:
        raise ValueError("expected mono audio")
    if y.size == 0:
        return BasicStats(0.0, sample_rate, DBFS_FLOOR, DBFS_FLOOR, 0.0)
    a = np.abs(y.astype(np.float64))
    return BasicStats(
        duration_s=y.size / sample_rate,
        sample_rate=sample_rate,
        rms_dbfs=_to_dbfs(float(np.sqrt(np.mean(np.square(a))))),
        peak_dbfs=_to_dbfs(float(a.max())),
        clipped_ratio=float(np.mean(a >= CLIP_THRESHOLD)),
    )


@dataclass(frozen=True)
class F0Track:
    """Frame-level F0. ``times[i] = i * hop_length / sample_rate`` (frame centres)."""

    times: NDArray[np.float64]
    f0_hz: NDArray[np.float64]  # NaN where unvoiced
    voiced_probability: NDArray[np.float64]
    sample_rate: int
    hop_length: int
    algorithm: AlgorithmRef = field(default=PYIN_ALGORITHM)

    @property
    def voiced_ratio(self) -> float:
        return float(np.mean(~np.isnan(self.f0_hz))) if self.f0_hz.size else 0.0

    def median_f0(self) -> float | None:
        voiced = self.f0_hz[~np.isnan(self.f0_hz)]
        return float(np.median(voiced)) if voiced.size else None


def estimate_f0(
    y: NDArray[np.floating],
    sample_rate: int,
    fmin: float = 60.0,
    fmax: float = 1200.0,
    frame_length: int = 2048,
    hop_length: int = 256,
) -> F0Track:
    """Probabilistic YIN (pYIN) F0 estimation via librosa."""
    if y.ndim != 1:
        raise ValueError("expected mono audio")
    f0, _voiced_flag, voiced_prob = librosa.pyin(
        y.astype(np.float32),
        fmin=fmin,
        fmax=fmax,
        sr=sample_rate,
        frame_length=frame_length,
        hop_length=hop_length,
        center=True,
    )
    times = np.arange(f0.shape[0], dtype=np.float64) * hop_length / sample_rate
    return F0Track(
        times=times,
        f0_hz=np.asarray(f0, dtype=np.float64),
        voiced_probability=np.asarray(voiced_prob, dtype=np.float64),
        sample_rate=sample_rate,
        hop_length=hop_length,
    )
