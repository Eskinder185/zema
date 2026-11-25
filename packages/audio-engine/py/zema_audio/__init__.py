"""ZEMA server-side audio analysis.

Timebase contract (AUDIO_ENGINE_SPEC.md §2): every time value produced here is
in seconds from the first sample of the analysed signal, computed from sample
indices (``frame_index * hop_length / sample_rate``), never from wall clocks.
Every analysis result records the algorithm id + version that produced it.
"""

from zema_audio.analysis import (
    PYIN_ALGORITHM,
    AlgorithmRef,
    BasicStats,
    F0Track,
    basic_stats,
    estimate_f0,
)
from zema_audio.synthetic import harmonic_tone, sine

__all__ = [
    "PYIN_ALGORITHM",
    "AlgorithmRef",
    "BasicStats",
    "F0Track",
    "basic_stats",
    "estimate_f0",
    "harmonic_tone",
    "sine",
]
