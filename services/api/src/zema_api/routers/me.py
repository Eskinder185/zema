from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.db import system_session
from zema_api.models import Profile, UserPreferences, UserRole
from zema_api.privacy import delete_account
from zema_api.schemas import MeResponse, PreferencesRead, PreferencesUpdate
from zema_api.storage import storage_from_settings

router = APIRouter(prefix="/api/v1/me", tags=["account"])


@router.get("", response_model=MeResponse)
def read_me(user: CurrentUser, db: DbSession) -> MeResponse:
    profile = db.get(Profile, user.id)
    roles = list(db.scalars(select(UserRole.role).where(UserRole.user_id == user.id)))
    return MeResponse(
        id=user.id,
        auth_provider=user.auth_provider,
        email=user.email,
        display_name=profile.display_name if profile else None,
        roles=roles or ["learner"],
        created_at=user.created_at,
    )


@router.get("/preferences", response_model=PreferencesRead)
def read_preferences(user: CurrentUser, db: DbSession) -> UserPreferences:
    prefs = db.get(UserPreferences, user.id)
    if prefs is None:
        prefs = UserPreferences(user_id=user.id)
        db.add(prefs)
        db.commit()
    return prefs


@router.put("/preferences", response_model=PreferencesRead)
def update_preferences(body: PreferencesUpdate, user: CurrentUser, db: DbSession) -> UserPreferences:
    prefs = db.get(UserPreferences, user.id) or UserPreferences(user_id=user.id)
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if changes.get("recording_retention_days") == 0:
        changes["recording_retention_days"] = None  # 0 = keep until deleted
    for field, value in changes.items():
        setattr(prefs, field, value)
    db.add(prefs)
    record_audit(
        db,
        actor_id=user.id,
        action="preferences.update",
        entity_type="user",
        entity_id=str(user.id),
        metadata={"fields": sorted(changes)},
    )
    db.commit()
    db.refresh(prefs)
    return prefs


class DeleteAccount(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: Literal["DELETE MY ACCOUNT"]


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    body: DeleteAccount,
    user: CurrentUser,
    db: DbSession,
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Erases the learner's personal data (recordings, history, lyrics, shares, AI keys); anonymises it."""
    db.rollback()  # end the request transaction; the erase runs in one system-context transaction
    storage = storage_from_settings(settings)
    try:
        with system_session() as s, s.begin():
            delete_account(s, storage, user.id)
    except Exception as exc:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Account deletion failed; nothing was removed"
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
