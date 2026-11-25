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
