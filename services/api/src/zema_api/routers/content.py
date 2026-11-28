"""Content workflow: drafts → technical review → content review → approved → published (→ archived).

Permissions are enforced here AND in the database (row-level security + the zema_content_guard trigger),
so a direct SQL write cannot skip a review. Nothing is ever published because a file was uploaded or analysed.
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, cast

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import CursorResult, select, update
from sqlalchemy.exc import DBAPIError

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.models import ContentItem, ContentReview, ContentVersion, PublicationEvent
from zema_api.roles import Roles, has_role, require_role, translate_db_error

router = APIRouter(prefix="/api/v1/content", tags=["content"])

Kind = Literal[
    "course",
    "exercise",
    "rhythm-pattern",
    "tuning-profile",
    "lyrics",
    "mezmur",
    "lesson-package",
    "demonstration",
]
State = Literal[
    "draft",
    "processing",
    "needs-technical-review",
    "needs-content-review",
    "approved",
    "published",
    "archived",
    "rejected",
]
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,120}$")


class Localized(BaseModel):
    model_config = ConfigDict(extra="forbid")
    en: str | None = Field(default=None, max_length=300)
    am: str | None = Field(default=None, max_length=300)


class Rights(BaseModel):
    model_config = ConfigDict(extra="forbid")
    holder: str = Field(min_length=1, max_length=200)
    license: Literal["owned", "licensed", "permission-granted", "public-domain", "cc-by", "cc-by-sa"]
    statement: str = Field(min_length=1, max_length=1000)
    evidence: str | None = Field(default=None, max_length=1000)


class ContentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Kind
    slug: str
    title: Localized
    body: dict[str, Any]
    rights: Rights
    sources: list[str] = Field(default_factory=list, max_length=20)
    has_audio: bool = False


class VersionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Localized
    body: dict[str, Any]
    rights: Rights
    sources: list[str] = Field(default_factory=list, max_length=20)
    has_audio: bool = False


class ReviewCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    review_type: Literal["technical", "content", "rights", "audio-quality"]
    decision: Literal["approve", "reject", "request-changes"]
    note: str | None = Field(default=None, max_length=2000)


class TransitionBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    to: State
    note: str | None = Field(default=None, max_length=2000)
    publish_at: datetime | None = None


class VersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    version: int
    title: dict[str, Any]
    body: dict[str, Any]
    rights: dict[str, Any]
    sources: list[Any]
    has_audio: bool
    created_by: uuid.UUID
    created_at: datetime


class ReviewRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    version: int
    review_type: str
    reviewer_id: uuid.UUID
    decision: str
    note: str | None
    created_at: datetime


class ItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    kind: str
    slug: str
    owner_id: uuid.UUID
    state: str
    current_version: int
    published_version: int | None
    publish_at: datetime | None
    created_at: datetime
    updated_at: datetime
    title: dict[str, Any] | None = None


class ItemDetail(ItemRead):
    versions: list[VersionRead]
    reviews: list[ReviewRead]
    allowed_transitions: list[str]


def _title_of(db: DbSession, item: ContentItem) -> dict[str, Any] | None:
    v = db.scalar(
        select(ContentVersion).where(
            ContentVersion.item_id == item.id, ContentVersion.version == item.current_version
        )
    )
    return v.title if v else None


def _item_read(db: DbSession, item: ContentItem) -> ItemRead:
    out = ItemRead.model_validate(item)
    out.title = _title_of(db, item)
    return out


def allowed_transitions(item: ContentItem, roles: set[str], user_id: uuid.UUID) -> list[str]:
    """Advisory (UI hint). The database remains the authority."""
    owner = item.owner_id == user_id
    editor = has_role(roles, "content-editor")
    reviewer = has_role(roles, "reviewer") and not owner
    s = item.state
    out: list[str] = []
    if s == "draft" and (owner or editor):
        out += ["needs-technical-review"]
    if s in ("needs-technical-review",) and reviewer:
        out += ["needs-content-review", "draft", "rejected"]
    if s == "needs-content-review" and reviewer:
        out += ["approved", "draft", "rejected"]
    if s == "approved":
        if editor:
            out += ["published"]
        if owner or editor:
            out += ["draft"]
    if s == "published" and editor:
        out += ["archived"]
    if s == "archived" and editor:
        out += ["draft"]
    if s == "rejected" and (owner or editor):
        out += ["draft"]
    return out


@router.get("/published", response_model=list[ItemRead])
def list_published(
    db: DbSession, kind: Kind | None = None, limit: Annotated[int, Query(ge=1, le=200)] = 100
) -> list[ItemRead]:
    """Public catalogue: only published (and not-scheduled-for-later) items; anonymous callers allowed."""
    q = select(ContentItem).where(ContentItem.state == "published")
    if kind:
        q = q.where(ContentItem.kind == kind)
    items = db.scalars(q.order_by(ContentItem.updated_at.desc()).limit(limit)).all()
    out: list[ItemRead] = []
    for item in items:
        v = db.scalar(
            select(ContentVersion).where(
                ContentVersion.item_id == item.id, ContentVersion.version == item.published_version
            )
        )
        read = ItemRead.model_validate(item)
        read.title = v.title if v else None
        out.append(read)
    return out


@router.get("/published/{slug}", response_model=ItemDetail)
def read_published(slug: str, db: DbSession) -> ItemDetail:
    item = db.scalar(select(ContentItem).where(ContentItem.slug == slug, ContentItem.state == "published"))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    version = db.scalar(
        select(ContentVersion).where(
            ContentVersion.item_id == item.id, ContentVersion.version == item.published_version
        )
    )
    read = ItemDetail(
        **ItemRead.model_validate(item).model_dump(),
        versions=[VersionRead.model_validate(version)] if version else [],
        reviews=[],
        allowed_transitions=[],
    )
    read.title = version.title if version else None
    return read


@router.get("", response_model=list[ItemRead])
def list_items(
    user: CurrentUser,
    db: DbSession,
    state: State | None = None,
    kind: Kind | None = None,
    mine: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[ItemRead]:
    q = select(ContentItem)
    if state:
        q = q.where(ContentItem.state == state)
    if kind:
        q = q.where(ContentItem.kind == kind)
    if mine:
        q = q.where(ContentItem.owner_id == user.id)
    return [_item_read(db, i) for i in db.scalars(q.order_by(ContentItem.updated_at.desc()).limit(limit))]


@router.post("", response_model=ItemDetail, status_code=status.HTTP_201_CREATED)
def create_item(body: ContentCreate, user: CurrentUser, db: DbSession, roles: Roles) -> ItemDetail:
    require_role(roles, "instructor", "content-editor")
    if not SLUG_RE.match(body.slug):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="slug must be lowercase letters, digits and hyphens (3-120)",
        )
    if not (body.title.en or body.title.am):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Provide an English or Amharic title"
        )
    try:
        item = ContentItem(kind=body.kind, slug=body.slug, owner_id=user.id, state="draft", current_version=1)
        db.add(item)
        db.flush()
        db.add(
            ContentVersion(
                item_id=item.id,
                version=1,
                title=body.title.model_dump(),
                body=body.body,
                rights=body.rights.model_dump(),
                sources=body.sources,
                has_audio=body.has_audio,
                created_by=user.id,
            )
        )
        record_audit(
            db,
            actor_id=user.id,
            action="content.create",
            entity_type="content_item",
            entity_id=str(item.id),
            metadata={"kind": body.kind},
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    return _detail(db, item, roles, user.id)


def _get(db: DbSession, item_id: uuid.UUID) -> ContentItem:
    item = db.get(ContentItem, item_id)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    return item


def _detail(db: DbSession, item: ContentItem, roles: set[str], user_id: uuid.UUID) -> ItemDetail:
    versions = db.scalars(
        select(ContentVersion).where(ContentVersion.item_id == item.id).order_by(ContentVersion.version)
    ).all()
    reviews = db.scalars(
        select(ContentReview).where(ContentReview.item_id == item.id).order_by(ContentReview.created_at)
    ).all()
    out = ItemDetail(
        **ItemRead.model_validate(item).model_dump(),
        versions=[VersionRead.model_validate(v) for v in versions],
        reviews=[ReviewRead.model_validate(r) for r in reviews],
        allowed_transitions=allowed_transitions(item, roles, user_id),
    )
    out.title = next((v.title for v in versions if v.version == item.current_version), None)
    return out


@router.get("/{item_id}", response_model=ItemDetail)
def read_item(item_id: uuid.UUID, user: CurrentUser, db: DbSession, roles: Roles) -> ItemDetail:
    return _detail(db, _get(db, item_id), roles, user.id)


@router.post("/{item_id}/versions", response_model=ItemDetail, status_code=status.HTTP_201_CREATED)
def new_version(
    item_id: uuid.UUID, body: VersionCreate, user: CurrentUser, db: DbSession, roles: Roles
) -> ItemDetail:
    item = _get(db, item_id)
    if item.state != "draft":
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="Only drafts can be edited; return the item to draft first"
        )
    if not (item.owner_id == user.id or has_role(roles, "content-editor")):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Only the owner or a content editor can edit")
    if not (body.title.en or body.title.am):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Provide an English or Amharic title"
        )
    try:
        n = item.current_version + 1
        db.add(
            ContentVersion(
                item_id=item.id,
                version=n,
                title=body.title.model_dump(),
                body=body.body,
                rights=body.rights.model_dump(),
                sources=body.sources,
                has_audio=body.has_audio,
                created_by=user.id,
            )
        )
        db.flush()
        db.execute(update(ContentItem).where(ContentItem.id == item.id).values(current_version=n))
        record_audit(
            db,
            actor_id=user.id,
            action="content.version",
            entity_type="content_item",
            entity_id=str(item.id),
            metadata={"version": n},
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    db.refresh(item)
    return _detail(db, item, roles, user.id)


@router.post("/{item_id}/reviews", response_model=ItemDetail, status_code=status.HTTP_201_CREATED)
def add_review(
    item_id: uuid.UUID, body: ReviewCreate, user: CurrentUser, db: DbSession, roles: Roles
) -> ItemDetail:
    require_role(roles, "reviewer")
    item = _get(db, item_id)
    if item.owner_id == user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Reviewers cannot review their own content")
    if item.state not in ("needs-technical-review", "needs-content-review"):
        raise HTTPException(status.HTTP_409_CONFLICT, detail="The item is not awaiting review")
    if body.review_type == "technical" and item.state != "needs-technical-review":
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="Technical review applies only in the technical-review stage"
        )
    if body.review_type != "technical" and item.state != "needs-content-review":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail="Content, rights and audio reviews apply in the content-review stage",
        )
    try:
        db.add(
            ContentReview(
                item_id=item.id,
                version=item.current_version,
                review_type=body.review_type,
                reviewer_id=user.id,
                decision=body.decision,
                note=body.note,
            )
        )
        record_audit(
            db,
            actor_id=user.id,
            action="content.review",
            entity_type="content_item",
            entity_id=str(item.id),
            metadata={"type": body.review_type, "decision": body.decision, "version": item.current_version},
        )
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    return _detail(db, item, roles, user.id)


@router.post("/{item_id}/transition", response_model=ItemDetail)
def transition(
    item_id: uuid.UUID, body: TransitionBody, user: CurrentUser, db: DbSession, roles: Roles
) -> ItemDetail:
    item = _get(db, item_id)
    previous = item.state
    try:
        values: dict[str, Any] = {"state": body.to}
        if body.to == "published":
            if body.publish_at is not None and body.publish_at.tzinfo is None:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, detail="publish_at must include a time zone"
                )
            values["published_version"] = item.current_version
            values["publish_at"] = body.publish_at
        elif body.publish_at is not None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail="publish_at applies only when publishing"
            )
        clone_from: ContentVersion | None = None
        if body.to == "draft" and previous != "processing":
            # Returning to draft starts a fresh version (copied from the last) so review restarts clean.
            clone_from = db.scalar(
                select(ContentVersion).where(
                    ContentVersion.item_id == item.id, ContentVersion.version == item.current_version
                )
            )
            if clone_from is not None:
                values["current_version"] = item.current_version + 1
        result = cast(
            CursorResult[Any],
            db.execute(update(ContentItem).where(ContentItem.id == item.id).values(**values)),
        )
        if result.rowcount != 1:
            # Row-level security filtered the update: this account may see the item but may not change it.
            db.rollback()
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="You are not allowed to change this item")
        if clone_from is not None:
            db.add(
                ContentVersion(
                    item_id=item.id,
                    version=values["current_version"],
                    title=clone_from.title,
                    body=clone_from.body,
                    rights=clone_from.rights,
                    sources=clone_from.sources,
                    has_audio=clone_from.has_audio,
                    created_by=user.id,
                )
            )
            db.flush()
        db.add(
            PublicationEvent(
                entity_type="content_item",
                entity_id=str(item.id),
                from_status=previous,
                to_status=body.to,
                actor_id=user.id,
                note=body.note,
            )
        )
        record_audit(
            db,
            actor_id=user.id,
            action=f"content.{body.to}",
            entity_type="content_item",
            entity_id=str(item.id),
            metadata={
                "from": previous,
                "version": item.current_version,
                "scheduled": body.publish_at.isoformat() if body.publish_at else None,
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except DBAPIError as exc:
        db.rollback()
        raise translate_db_error(exc) from exc
    db.refresh(item)
    return _detail(db, item, roles, user.id)


@router.get("/{item_id}/history")
def history(item_id: uuid.UUID, user: CurrentUser, db: DbSession, roles: Roles) -> list[dict[str, Any]]:
    """Publication events for an item (visible to those who can see the item)."""
    item = _get(db, item_id)
    if not (item.owner_id == user.id or has_role(roles, "content-editor") or has_role(roles, "reviewer")):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Not allowed")
    rows = db.scalars(
        select(PublicationEvent)
        .where(PublicationEvent.entity_type == "content_item", PublicationEvent.entity_id == str(item.id))
        .order_by(PublicationEvent.created_at)
    )
    return [
        {
            "from": r.from_status,
            "to": r.to_status,
            "actor_id": str(r.actor_id) if r.actor_id else None,
            "note": r.note,
            "at": r.created_at.astimezone(UTC).isoformat(),
        }
        for r in rows
    ]
