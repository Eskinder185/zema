"""Role lookup and database-error translation shared by the Phase 4 routers."""

import re
import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from zema_api.auth import CurrentUser, DbSession
from zema_api.models import UserRole


def roles_of(db: Session, user_id: uuid.UUID) -> set[str]:
    rows = set(db.scalars(select(UserRole.role).where(UserRole.user_id == user_id)))
    rows.add("learner")
    return rows


def has_role(roles: set[str], wanted: str) -> bool:
    return wanted in roles or "admin" in roles


def current_roles(user: CurrentUser, db: DbSession) -> set[str]:
    return roles_of(db, user.id)


Roles = Annotated[set[str], Depends(current_roles)]


def require_role(roles: set[str], *wanted: str) -> None:
    if not any(has_role(roles, w) for w in wanted):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"Requires one of: {', '.join(wanted)}")


_MESSAGE = re.compile(r"^(.*?)(?:\nCONTEXT:|\n\[SQL:|$)", re.S)


def translate_db_error(exc: DBAPIError) -> HTTPException:
    """Workflow guards raise SQLSTATEs; surface them as clean HTTP errors (never raw SQL)."""
    state = getattr(exc.orig, "sqlstate", None) or getattr(getattr(exc.orig, "diag", None), "sqlstate", None)
    raw = str(exc.orig).strip()
    msg = _MESSAGE.match(raw)
    detail = (msg.group(1).strip() if msg else raw).splitlines()[0][:300] if raw else "Request rejected"
    if state == "42501":
        return HTTPException(status.HTTP_403_FORBIDDEN, detail=detail)
    if state in ("23001", "23514"):
        return HTTPException(status.HTTP_409_CONFLICT, detail=detail)
    if state == "23505" or isinstance(exc, IntegrityError):
        return HTTPException(status.HTTP_409_CONFLICT, detail="Conflicts with an existing record")
    if state == "42501" or "row-level security" in raw:
        return HTTPException(status.HTTP_403_FORBIDDEN, detail="Not permitted")
    return HTTPException(status.HTTP_400_BAD_REQUEST, detail="Request rejected")
