import pytest

from zema_worker.handlers import HANDLERS, audio_selftest, diagnostics_ping


def test_ping_echoes_payload() -> None:
    result = diagnostics_ping({"echo": "selam"})
    assert result["pong"] is True
    assert result["echo"] == "selam"


def test_audio_selftest_runs_real_pitch_estimation() -> None:
    result = audio_selftest({"frequency_hz": 261.63})
    assert result["synthetic"] is True
    assert result["passed"] is True
    assert abs(result["error_cents"]) < 20
    assert result["algorithm"] == {"id": "zema.pyin", "version": "1.0.0"}


def test_audio_selftest_validates_input() -> None:
    with pytest.raises(ValueError, match="between"):
        audio_selftest({"frequency_hz": 5})


def test_registered_handlers_match_api_job_types() -> None:
    from typing import get_args

    from zema_api.schemas import JobType

    assert set(get_args(JobType)) == set(HANDLERS)
