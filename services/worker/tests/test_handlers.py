from typing import Any, cast

import pytest

from zema_api.jobs.context import JobContext
from zema_worker.handlers import HANDLERS, audio_selftest, diagnostics_ping

CTX = cast(JobContext, None)  # these handlers do not touch the context


def test_ping_echoes_payload() -> None:
    result = diagnostics_ping({"echo": "selam"}, CTX)
    assert result["pong"] is True
    assert result["echo"] == "selam"


def test_audio_selftest_runs_real_pitch_estimation() -> None:
    result: dict[str, Any] = audio_selftest({"frequency_hz": 261.63}, CTX)
    assert result["synthetic"] is True
    assert result["passed"] is True
    assert abs(result["error_cents"]) < 20
    assert result["algorithm"] == {"id": "zema.pyin", "version": "1.0.0"}


def test_audio_selftest_validates_input() -> None:
    with pytest.raises(ValueError, match="between"):
        audio_selftest({"frequency_hz": 5}, CTX)


def test_every_client_job_type_has_a_handler() -> None:
    from typing import get_args

    from zema_api.schemas import JobType

    assert set(get_args(JobType)) <= set(HANDLERS)
    assert "audio.analyze_reference" in HANDLERS
