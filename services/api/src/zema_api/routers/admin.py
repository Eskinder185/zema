"""Administration: role management (administrators only). Every change is audited."""

import uuid
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, select

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.db import system_session
from zema_api.models import User, UserRole
from zema_api.models.identity import ROLES
from zema_api.roles import Roles, require_role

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
