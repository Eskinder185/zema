"""Job handlers. Each must be idempotent (at-least-once delivery) and return a JSON-serialisable dict."""

import math
import platform
import uuid
from collections.abc import Callable
from importlib.metadata import version
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from zema_api.config import Settings, get_settings
from zema_api.jobs.context import JobContext
from zema_api.storage import storage_from_settings
from zema_audio import PYIN_ALGORITHM, basic_stats, estimate_f0, harmonic_tone
from zema_worker.reference import analyze_reference, mark_item_failed

Handler = Callable[[dict[str, Any], JobContext], dict[str, Any]]


def diagnostics_ping(payload: dict[str, Any], ctx: JobContext) -> dict[str, Any]:
    return {"pong": True, "worker_host": platform.node(), "echo": payload.get("echo")}


def audio_selftest(payload: dict[str, Any], ctx: JobContext) -> dict[str, Any]:
    """Runs the real DSP stack on a synthetic tone (labelled synthetic — never learner analysis)."""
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
    "audio.analyze_reference": analyze_reference,
}

FAILURE_HOOKS: dict[str, Callable[[dict[str, Any], str, sessionmaker[Session]], None]] = {
    "audio.analyze_reference": mark_item_failed,
}


def run_job(
    job_id: uuid.UUID,
    job_type: str,
    payload: dict[str, Any],
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> dict[str, Any]:
    handler = HANDLERS.get(job_type)
    if handler is None:
        raise LookupError(f"no handler for job type {job_type!r}")
    ctx = JobContext(
        job_id=job_id,
        session_factory=session_factory,
        storage=storage_from_settings(settings),
        settings=settings,
    )
    return handler(payload, ctx)


def run_job_isolated(job_id: str, job_type: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Entry point inside the spawned child process (fresh engine and settings)."""
    from zema_api.db import get_sessionmaker

    return run_job(uuid.UUID(job_id), job_type, payload, get_sessionmaker(), get_settings())


def run_failure_hook(
    job_type: str, payload: dict[str, Any], error: str, session_factory: sessionmaker[Session]
) -> None:
    hook = FAILURE_HOOKS.get(job_type)
    if hook:
        hook(payload, error, session_factory)
