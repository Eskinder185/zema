from fastapi import APIRouter
from sqlalchemy import select

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.models import Profile, UserPreferences, UserRole
from zema_api.schemas import MeResponse, PreferencesRead, PreferencesUpdate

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
