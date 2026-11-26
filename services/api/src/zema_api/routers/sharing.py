"""Private instructor-learner sharing. Nothing is public; every share is explicit and revocable."""

import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.exc import DBAPIError

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.db import system_session
from zema_api.media_tokens import sign
from zema_api.models import (
    Assignment,
    LibraryItem,
    MediaAsset,
    MistakeEvent,
    PerformanceMetric,
    PracticeSession,
    Profile,
    Share,
    ShareAnnotation,
    User,
    UserRole,
)
from zema_api.roles import Roles, require_role, translate_db_error

router = APIRouter(prefix="/api/v1", tags=["sharing"])
SettingsDep = Annotated[Settings, Depends(get_settings)]


class ShareCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    #: The instructor's user id ("share code" shown on their Account page) or e-mail.
    instructor: str = Field(min_length=3, max_length=320)
    target_type: Literal["practice_session", "library_item"]
    target_id: uuid.UUID
    note: str | None = Field(default=None, max_length=1000)


class ShareRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    learner_id: uuid.UUID
    instructor_id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    note: str | None
    status: str
    created_at: datetime
    revoked_at: datetime | None
    learner_name: str | None = None
    instructor_name: str | None = None


class AnnotationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    at_s: float | None = Field(default=None, ge=0, le=36_000)
    text: str = Field(min_length=1, max_length=2000)
    lang: str = Field(default="en", pattern=r"^[a-z]{2,3}$")


class AnnotationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    author_id: uuid.UUID
    at_s: float | None
    text: str
    lang: str
    created_at: datetime


class AssignmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    learner_id: uuid.UUID
    lesson_key: str = Field(min_length=3, max_length=160, pattern=r"^[A-Za-z0-9:_.-]+$")
    note: str | None = Field(default=None, max_length=1000)
    due_on: date | None = None


class AssignmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    instructor_id: uuid.UUID
    learner_id: uuid.UUID
    lesson_key: str
    note: str | None
    due_on: date | None
    status: str
    created_at: datetime


def _name(db: DbSession, user_id: uuid.UUID) -> str | None:
    with system_session() as s:
        p = s.get(Profile, user_id)
        return p.display_name if p else None


def _read(db: DbSession, share: Share) -> ShareRead:
    out = ShareRead.model_validate(share)
    out.learner_name = _name(db, share.learner_id)
    out.instructor_name = _name(db, share.instructor_id)
    return out


def _resolve_instructor(ref: str) -> uuid.UUID:
    """One generic error for 'no such user' and 'not an instructor' so addresses cannot be enumerated."""
    generic = HTTPException(status.HTTP_404_NOT_FOUND, detail="No instructor found for that code or address")
    with system_session() as s:
        user: User | None
        try:
            user = s.get(User, uuid.UUID(ref))
        except ValueError:
            user = s.scalar(select(User).where(User.email == ref.lower()))
        if user is None or user.deleted_at is not None:
            raise generic
        roles = set(s.scalars(select(UserRole.role).where(UserRole.user_id == user.id)))
        if not ({"instructor", "admin"} & roles):
            raise generic
        return user.id


@router.post("/shares", response_model=ShareRead, status_code=status.HTTP_201_CREATED)
def create_share(body: ShareCreate, user: CurrentUser, db: DbSession) -> ShareRead:
    instructor_id = _resolve_instructor(body.instructor)
    if instructor_id == user.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="You cannot share with yourself")
    if body.target_type == "practice_session":
        target = db.get(PracticeSession, body.target_id)
        owned = target is not None and target.user_id == user.id
    else:
        item = db.get(LibraryItem, body.target_id)
        owned = item is not None and item.owner_id == user.id and item.deleted_at is None
    if not owned:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Nothing of yours to share with that id")
    try:
        share = Share(
            learner_id=user.id,
            instructor_id=instructor_id,
            target_type=body.target_type,
            target_id=body.target_id,
            note=body.note,
        )
        db.add(share)
        db.flush()
        record_audit(
            db,
            actor_id=user.id,
            action="share.create",
            entity_type="share",
            entity_id=str(share.id),
            metadata={"target_type": body.target_type},
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    return _read(db, share)


@router.get("/shares", response_model=list[ShareRead])
def list_shares(
    user: CurrentUser, db: DbSession, role: Literal["learner", "instructor"] = "learner"
) -> list[ShareRead]:
    col = Share.learner_id if role == "learner" else Share.instructor_id
    return [
        _read(db, s)
        for s in db.scalars(select(Share).where(col == user.id).order_by(Share.created_at.desc()))
    ]


@router.delete("/shares/{share_id}", response_model=ShareRead)
def revoke_share(share_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ShareRead:
    share = db.get(Share, share_id)
    if share is None or share.learner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    if share.status == "active":
        db.execute(
            update(Share).where(Share.id == share.id).values(status="revoked", revoked_at=datetime.now(UTC))
        )
        record_audit(
            db, actor_id=user.id, action="share.revoke", entity_type="share", entity_id=str(share.id)
        )
        db.commit()
        db.refresh(share)
    return _read(db, share)


def _visible_share(db: DbSession, user: CurrentUser, share_id: uuid.UUID) -> Share:
    share = db.get(Share, share_id)  # RLS: the learner, or the instructor while active
    if share is None or user.id not in (share.learner_id, share.instructor_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    return share


@router.get("/shares/{share_id}")
def share_detail(share_id: uuid.UUID, user: CurrentUser, db: DbSession) -> dict[str, Any]:
    share = _visible_share(db, user, share_id)
    out: dict[str, Any] = {
        "share": _read(db, share).model_dump(mode="json"),
        "annotations": [],
        "report": None,
        "item": None,
    }
    notes = db.scalars(
        select(ShareAnnotation)
        .where(ShareAnnotation.share_id == share.id)
        .order_by(ShareAnnotation.created_at)
    )
    out["annotations"] = [AnnotationRead.model_validate(n).model_dump(mode="json") for n in notes]
    if share.target_type == "practice_session":
        sess = db.get(PracticeSession, share.target_id)  # RLS: owner, or instructor via the active share
        if sess is not None:
            metrics = db.scalars(
                select(PerformanceMetric).where(PerformanceMetric.session_id == sess.id)
            ).all()
            mistakes = db.scalars(select(MistakeEvent).where(MistakeEvent.session_id == sess.id)).all()
            out["report"] = {
                "started_at": sess.started_at.isoformat(),
                "ended_at": sess.ended_at.isoformat() if sess.ended_at else None,
                "academy": sess.academy_id,
                "exercise_key": sess.exercise_key,
                "speed": sess.speed,
                "metrics": [
                    {
                        "status": m.status,
                        "overall": m.overall,
                        "coverage": m.coverage,
                        "dimensions": m.dimensions,
                        "reasons": m.reasons,
                    }
                    for m in metrics
                ],
                "findings": [
                    {"kind": f.kind, "start_s": f.start_s, "end_s": f.end_s, "magnitude": f.magnitude}
                    for f in mistakes
                ],
            }
    else:
        item = db.get(LibraryItem, share.target_id)
        if item is not None:
            out["item"] = {
                "title_am": item.title_am,
                "title_en": item.title_en,
                "performer": item.performer,
                "has_audio": item.playback_asset_id is not None,
            }
    return out


@router.post(
    "/shares/{share_id}/annotations", response_model=AnnotationRead, status_code=status.HTTP_201_CREATED
)
def add_annotation(
    share_id: uuid.UUID, body: AnnotationCreate, user: CurrentUser, db: DbSession
) -> ShareAnnotation:
    share = _visible_share(db, user, share_id)
    if share.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, detail="This share has been revoked")
    try:
        note = ShareAnnotation(
            share_id=share.id, author_id=user.id, at_s=body.at_s, text=body.text, lang=body.lang
        )
        db.add(note)
        db.flush()
        record_audit(
            db, actor_id=user.id, action="share.annotate", entity_type="share", entity_id=str(share.id)
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    return note


@router.get("/shares/{share_id}/media-url")
def share_media_url(
    share_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep
) -> dict[str, str]:
    """Signed playback URL for a shared recording (re-checked on every fetch, so revoking is immediate)."""
    share = _visible_share(db, user, share_id)
    if share.target_type != "library_item" or share.status != "active":
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No shared recording")
    item = db.get(LibraryItem, share.target_id)
    if item is None or item.playback_asset_id is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No shared recording")
    token, _ = sign(settings, item.playback_asset_id, user.id)
    return {"url": f"/api/v1/media/{item.playback_asset_id}/content?token={token}"}


# ---- assignments --------------------------------------------------------------------------------


@router.post("/assignments", response_model=AssignmentRead, status_code=status.HTTP_201_CREATED)
def create_assignment(body: AssignmentCreate, user: CurrentUser, db: DbSession, roles: Roles) -> Assignment:
    require_role(roles, "instructor")
    related = db.scalar(
        select(Share.id).where(
            Share.instructor_id == user.id, Share.learner_id == body.learner_id, Share.status == "active"
        )
    )
    if related is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail="You can assign lessons only to learners who have shared something with you",
        )
    try:
        a = Assignment(
            instructor_id=user.id,
            learner_id=body.learner_id,
            lesson_key=body.lesson_key,
            note=body.note,
            due_on=body.due_on,
        )
        db.add(a)
        db.flush()
        record_audit(
            db, actor_id=user.id, action="assignment.create", entity_type="assignment", entity_id=str(a.id)
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    return a


@router.get("/assignments", response_model=list[AssignmentRead])
def list_assignments(
    user: CurrentUser,
    db: DbSession,
    role: Literal["learner", "instructor"] = "learner",
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[Assignment]:
    col = Assignment.learner_id if role == "learner" else Assignment.instructor_id
    return list(
        db.scalars(
            select(Assignment).where(col == user.id).order_by(Assignment.created_at.desc()).limit(limit)
        )
    )


class AssignmentPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["assigned", "done", "dismissed"]


@router.patch("/assignments/{assignment_id}", response_model=AssignmentRead)
def patch_assignment(
    assignment_id: uuid.UUID, body: AssignmentPatch, user: CurrentUser, db: DbSession
) -> Assignment:
    a = db.get(Assignment, assignment_id)
    if a is None or user.id not in (a.learner_id, a.instructor_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    a.status = body.status
    record_audit(
        db,
        actor_id=user.id,
        action="assignment.update",
        entity_type="assignment",
        entity_id=str(a.id),
        metadata={"status": body.status},
    )
    db.commit()
    return a


_ = MediaAsset  # imported for type-checkers that follow model registration
