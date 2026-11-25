from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text

from zema_api import __version__
from zema_api.config import Settings, get_settings
from zema_api.db import get_engine
from zema_api.jobs.queue import RedisJobQueue, queue_from_settings
from zema_api.schemas import CheckResult, HealthResponse, ReadinessResponse

router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("", response_model=HealthResponse)
def liveness(settings: Annotated[Settings, Depends(get_settings)]) -> HealthResponse:
    """Process is up. Does not touch dependencies (use /ready for that)."""
    return HealthResponse(
        status="ok", service="zema-api", version=__version__, environment=settings.env, time=datetime.now(UTC)
    )


def _check_database() -> CheckResult:
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
            current = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
        from zema_api.migrations_info import head_revision

        head = head_revision()
        if current != head:
            return CheckResult(ok=False, detail=f"migrations pending: at {current}, head {head}")
        return CheckResult(ok=True, detail=f"migrations at head ({head})")
    except Exception as exc:
        return CheckResult(ok=False, detail=type(exc).__name__)


def _check_queue() -> CheckResult:
    try:
        queue = queue_from_settings()
        if queue is None:
            return CheckResult(ok=False, detail="queue not configured")
        if isinstance(queue, RedisJobQueue):
            queue.redis.ping()
            return CheckResult(ok=True, detail=f"redis (depth {queue.depth()})")
        return CheckResult(ok=True, detail=f"postgres (depth {queue.depth()})")
    except Exception as exc:
        return CheckResult(ok=False, detail=type(exc).__name__)


def dependency_report() -> ReadinessResponse:
    checks = {"database": _check_database(), "queue": _check_queue()}
    return ReadinessResponse(status="ok" if all(c.ok for c in checks.values()) else "degraded", checks=checks)


@router.get("/ready", response_model=ReadinessResponse)
def readiness(response: Response) -> ReadinessResponse:
    """For orchestrators/load balancers: HTTP 503 unless every dependency is healthy."""
    report = dependency_report()
    if report.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report


status_router = APIRouter(prefix="/api/v1", tags=["health"])


@status_router.get("/status", response_model=ReadinessResponse)
def service_status() -> ReadinessResponse:
    """For the UI: same report as /ready but always HTTP 200 (degraded is a normal, displayable state)."""
    return dependency_report()
