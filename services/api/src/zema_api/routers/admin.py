"""Administration: role management (administrators only). Every change is audited."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, func, select, text

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.db import system_session
from zema_api.models import ProcessingJob, User, UserRole, WorkerHeartbeat
from zema_api.models.identity import ROLES
from zema_api.observability import metrics
from zema_api.roles import Roles, require_role
from zema_api.storage import storage_from_settings

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


class RoleChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: uuid.UUID
    role: Literal["learner", "instructor", "content-editor", "reviewer", "admin"]
    action: Literal["grant", "revoke"]


@router.post("/roles")
def change_role(body: RoleChange, user: CurrentUser, db: DbSession, roles: Roles) -> dict[str, list[str]]:
    require_role(roles, "admin")
    assert body.role in ROLES
    if body.action == "revoke" and body.user_id == user.id and body.role == "admin":
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="Administrators cannot remove their own administrator role"
        )
    with system_session() as s, s.begin():
        if s.get(User, body.user_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No such user")
        if body.action == "grant":
            if s.get(UserRole, (body.user_id, body.role)) is None:
                s.add(UserRole(user_id=body.user_id, role=body.role, granted_by=user.id))
        else:
            s.execute(delete(UserRole).where(UserRole.user_id == body.user_id, UserRole.role == body.role))
        s.flush()
        current = sorted(s.scalars(select(UserRole.role).where(UserRole.user_id == body.user_id)))
    record_audit(
        db,
        actor_id=user.id,
        action=f"role.{body.action}",
        entity_type="user",
        entity_id=str(body.user_id),
        metadata={"role": body.role},
    )
    db.commit()
    return {"roles": current}


ALERTS = {
    "queue_oldest_s": 600,
    "failed_24h": 5,
    "error_rate": 0.05,
    "p95_ms": 2000,
    "auth_failures": 200,
    "worker_stale_s": 90,
}


@router.get("/ops")
def operations_status(
    user: CurrentUser, db: DbSession, roles: Roles, settings: Annotated[Settings, Depends(get_settings)]
) -> dict[str, Any]:
    """Operational status for administrators: no personal content, only counts, ages and timings."""
    require_role(roles, "admin")
    now = datetime.now(UTC)
    with system_session() as s:
        started = datetime.now(UTC)
        s.execute(text("SELECT 1"))
        db_ms = round((datetime.now(UTC) - started).total_seconds() * 1000, 1)
        by_status = dict(
            s.execute(select(ProcessingJob.status, func.count()).group_by(ProcessingJob.status)).all()
        )
        oldest = s.scalar(select(func.min(ProcessingJob.queued_at)).where(ProcessingJob.status == "queued"))
        failed_24h = (
            s.scalar(
                select(func.count())
                .select_from(ProcessingJob)
                .where(ProcessingJob.status == "failed", ProcessingJob.updated_at > now - timedelta(hours=24))
            )
            or 0
        )
        workers: list[dict[str, Any]] = [
            {"worker": w.worker_id[:40], "seen_s_ago": int((now - w.seen_at).total_seconds()), "info": w.info}
            for w in s.scalars(select(WorkerHeartbeat).order_by(WorkerHeartbeat.seen_at.desc()).limit(20))
        ]
        users = s.scalar(select(func.count()).select_from(User).where(User.deleted_at.is_(None))) or 0
    storage_state: dict[str, Any]
    try:
        storage = storage_from_settings(settings)
        key = f"healthcheck/{uuid.uuid4().hex}"
        storage.put(key, b"ok", "text/plain")
        ok = storage.get(key) == b"ok"
        storage.delete(key)
        storage_state = {"ok": ok, "backend": settings.storage_backend}
    except Exception as exc:
        storage_state = {
            "ok": False,
            "backend": settings.storage_backend,
            "error": type(exc).__name__,
        }
    api: dict[str, Any] = metrics.snapshot()
    oldest_s = int((now - oldest).total_seconds()) if oldest else 0
    live = [w for w in workers if w["seen_s_ago"] <= ALERTS["worker_stale_s"]]
    alerts = []
    if not live:
        alerts.append("no-live-worker")
    if oldest_s > ALERTS["queue_oldest_s"]:
        alerts.append("queue-backlog")
    if failed_24h > ALERTS["failed_24h"]:
        alerts.append("job-failures")
    if api["error_rate"] > ALERTS["error_rate"] and api["requests"] > 50:
        alerts.append("api-error-rate")
    if (api["latency_p95_ms"] or 0) > ALERTS["p95_ms"]:
        alerts.append("api-latency")
    if api["auth_failures"] > ALERTS["auth_failures"]:
        alerts.append("auth-abuse")
    if not storage_state["ok"]:
        alerts.append("storage-failure")
    return {
        "time": now.isoformat(),
        "alerts": alerts,
        "thresholds": ALERTS,
        "api": api,
        "database": {"ok": True, "latency_ms": db_ms},
        "queue": {"by_status": by_status, "oldest_queued_s": oldest_s, "failed_24h": failed_24h},
        "workers": workers,
        "storage": storage_state,
        "accounts": users,
    }
