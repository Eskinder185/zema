"""Phase 4: content workflow, studio data, instructor sharing, AI provider settings, learner state."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import PUBLICATION_STATUSES, Base, created_at, in_check, updated_at, uuid_pk

CONTENT_KINDS = (
    "course",
    "exercise",
    "rhythm-pattern",
    "tuning-profile",
    "lyrics",
    "mezmur",
    "lesson-package",
    "demonstration",
)
REVIEW_TYPES = ("technical", "content", "rights", "audio-quality")
REVIEW_DECISIONS = ("approve", "reject", "request-changes")
SHARE_TARGETS = ("practice_session", "library_item")
AI_KINDS = ("local", "openai-compatible", "custom")


class ContentItem(Base):
    """A piece of authored content moving through the review/publication workflow."""

    __tablename__ = "content_items"
    __table_args__ = (
        CheckConstraint(in_check("kind", CONTENT_KINDS), name="kind"),
        CheckConstraint(in_check("state", PUBLICATION_STATUSES), name="state"),
        Index("ix_content_items_state", "state"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    kind: Mapped[str] = mapped_column(String(24))
    slug: Mapped[str] = mapped_column(String(160), unique=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    state: Mapped[str] = mapped_column(String(24), default="draft", server_default="draft")
    current_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    published_version: Mapped[int | None] = mapped_column(Integer)
    #: Scheduled publication: an approved item becomes visible only once this time has passed.
    publish_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class ContentVersion(Base):
    """Immutable snapshot. Edits create a new version; reviews always refer to a specific version."""

    __tablename__ = "content_versions"
    __table_args__ = (UniqueConstraint("item_id", "version"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("content_items.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    title: Mapped[dict[str, Any]] = mapped_column()
    body: Mapped[dict[str, Any]] = mapped_column()
    #: {"holder", "license", "statement", "evidence"} — required before rights approval.
    rights: Mapped[dict[str, Any]] = mapped_column()
    sources: Mapped[list[Any]] = mapped_column(default=list)
    has_audio: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = created_at()


class ContentReview(Base):
    """Append-only reviews. Reviewers may not review content they own."""

    __tablename__ = "content_reviews"
    __table_args__ = (
        CheckConstraint(in_check("review_type", REVIEW_TYPES), name="review_type"),
        CheckConstraint(in_check("decision", REVIEW_DECISIONS), name="decision"),
        Index("ix_content_reviews_item_version", "item_id", "version"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("content_items.id", ondelete="CASCADE"))
    version: Mapped[int] = mapped_column(Integer)
    review_type: Mapped[str] = mapped_column(String(16))
    reviewer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    decision: Mapped[str] = mapped_column(String(16))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at()


class LyricsDocument(Base):
    __tablename__ = "lyrics_documents"

    id: Mapped[uuid.UUID] = uuid_pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    library_item_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("library_items.id", ondelete="CASCADE"), index=True
    )
    language: Mapped[str] = mapped_column(String(16))
    doc: Mapped[dict[str, Any]] = mapped_column()
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class Collection(Base):
    __tablename__ = "collections"
    __table_args__ = (CheckConstraint(in_check("kind", ("collection", "playlist")), name="kind"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(16), default="collection", server_default="collection")
    #: [{"type": "library_item" | "exercise", "id": "..."}]
    items: Mapped[list[Any]] = mapped_column(default=list)
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class Share(Base):
    """A learner's explicit, revocable grant of ONE practice report or recording to ONE instructor."""

    __tablename__ = "shares"
    __table_args__ = (
        CheckConstraint(in_check("target_type", SHARE_TARGETS), name="target_type"),
        CheckConstraint(in_check("status", ("active", "revoked")), name="status"),
        CheckConstraint("learner_id <> instructor_id", name="not_self"),
        Index(
            "uq_shares_active",
            "learner_id",
            "instructor_id",
            "target_type",
            "target_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    instructor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    target_type: Mapped[str] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID] = mapped_column()
    note: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(12), default="active", server_default="active")
    created_at: Mapped[datetime] = created_at()
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ShareAnnotation(Base):
    __tablename__ = "share_annotations"

    id: Mapped[uuid.UUID] = uuid_pk()
    share_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("shares.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    at_s: Mapped[float | None] = mapped_column(Float)
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(8), default="en", server_default="en")
    created_at: Mapped[datetime] = created_at()


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        CheckConstraint(in_check("status", ("assigned", "done", "dismissed")), name="status"),
        CheckConstraint("learner_id <> instructor_id", name="not_self"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    instructor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lesson_key: Mapped[str] = mapped_column(String(160))
    note: Mapped[str | None] = mapped_column(Text)
    due_on: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(12), default="assigned", server_default="assigned")
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class AiProviderConfig(Base):
    """Optional AI provider. The API key is encrypted at rest and never returned to any client."""

    __tablename__ = "ai_provider_configs"
    __table_args__ = (CheckConstraint(in_check("kind", AI_KINDS), name="kind"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(24))
    base_url: Mapped[str] = mapped_column(String(500))
    model: Mapped[str | None] = mapped_column(String(200))
    encrypted_key: Mapped[bytes | None] = mapped_column(LargeBinary)
    key_hint: Mapped[str | None] = mapped_column(String(8))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class LearnerState(Base):
    """Synchronised learner settings (profile extras, plan overrides, goals, manual marks, collections cache)."""

    __tablename__ = "learner_state"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column()
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    updated_at: Mapped[datetime] = updated_at()
