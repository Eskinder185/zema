"""Job handlers. Each must be idempotent (at-least-once delivery) and return a JSON-serialisable dict."""

import math
import platform
from collections.abc import Callable
from importlib.metadata import version
from typing import Any

from zema_audio import PYIN_ALGORITHM, basic_stats, estimate_f0, harmonic_tone

Handler = Callable[[dict[str, Any]], dict[str, Any]]


def diagnostics_ping(payload: dict[str, Any]) -> dict[str, Any]:
    return {"pong": True, "worker_host": platform.node(), "echo": payload.get("echo")}


def audio_selftest(payload: dict[str, Any]) -> dict[str, Any]:
    """Runs the real DSP stack on a synthetic tone and verifies the estimate.

    This is an infrastructure self-test, clearly labelled as synthetic — it is
    never presented as an analysis of a learner's voice.
    """
    expected_hz = float(payload.get("frequency_hz", 220.0))
    if not 60.0 <= expected_hz <= 1000.0:
        raise ValueError("frequency_hz must be between 60 and 1000")
    sample_rate = 22050
    signal = harmonic_tone(expected_hz, sample_rate, 1.0)
    track = estimate_f0(signal, sample_rate)
    median = track.median_f0()
    error_cents = 1200 * math.log2(median / expected_hz) if median else None
    stats = basic_stats(signal, sample_rate)
    return {
        "synthetic": True,
        "expected_hz": expected_hz,
        "median_f0_hz": median,
        "error_cents": error_cents,
        "voiced_ratio": track.voiced_ratio,
        "rms_dbfs": stats.rms_dbfs,
        "algorithm": {"id": PYIN_ALGORITHM.id, "version": PYIN_ALGORITHM.version},
        "librosa_version": version("librosa"),
        "passed": error_cents is not None and abs(error_cents) < 20 and track.voiced_ratio > 0.8,
    }


HANDLERS: dict[str, Handler] = {
    "diagnostics.ping": diagnostics_ping,
    "audio.selftest": audio_selftest,
}
