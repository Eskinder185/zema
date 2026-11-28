"""Processing jobs, instructor reviews, publication workflow and audit trail."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import PUBLICATION_STATUSES, Base, created_at, in_check, updated_at, uuid_pk

JOB_TYPES = ("diagnostics.ping", "audio.selftest", "audio.analyze_reference", "audio.analyze_take")
JOB_STATUSES = ("queued", "running", "succeeded", "failed", "cancelled")


class ProcessingJob(Base):
    """Authoritative job state. Redis carries only job ids (at-least-once delivery)."""

    __tablename__ = "processing_jobs"
    __table_args__ = (
        CheckConstraint(in_check("type", JOB_TYPES), name="type"),
        CheckConstraint(in_check("status", JOB_STATUSES), name="status"),
        CheckConstraint("attempts >= 0 AND max_attempts >= 1", name="attempts"),
        Index("ix_processing_jobs_status_queued", "status", "queued_at"),
        Index("ix_processing_jobs_owner_created", "owner_id", "queued_at"),
        Index(
            "uq_processing_jobs_idempotency",
            "owner_id",
            "idempotency_key",
            unique=True,
            postgresql_where=text("idempotency_key IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(48))
    status: Mapped[str] = mapped_column(String(16), default="queued", server_default="queued")
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)
    result: Mapped[dict[str, Any] | None] = mapped_column()
    error: Mapped[str | None] = mapped_column(Text)
    attempts: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    max_attempts: Mapped[int] = mapped_column(SmallInteger, default=3, server_default="3")
    progress: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    stage: Mapped[str | None] = mapped_column(String(48))
    cancel_requested: Mapped[bool] = mapped_column(default=False, server_default="false")
    idempotency_key: Mapped[str | None] = mapped_column(String(128))
    next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    dead_lettered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    queued_at: Mapped[datetime] = created_at()
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = updated_at()


class InstructorReview(Base):
    __tablename__ = "instructor_reviews"
    __table_args__ = (CheckConstraint("rating IS NULL OR rating BETWEEN 1 AND 5", name="rating"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_sessions.id", ondelete="CASCADE"), index=True
    )
    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    instructor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    #: [{"at_s": 12.3, "text": "...", "lang": "am"}]
    comments: Mapped[list[Any]] = mapped_column(default=list)
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class PublicationEvent(Base):
    """State transitions of publishable content (draft → in-review → approved → published)."""

    __tablename__ = "publication_events"
    __table_args__ = (
        CheckConstraint(
            in_check(
                "entity_type",
                ("course", "lesson", "mezmur", "learning_pathway", "rhythm_pattern", "content_item"),
            ),
            name="entity_type",
        ),
        CheckConstraint(in_check("to_status", PUBLICATION_STATUSES), name="to_status"),
        Index("ix_publication_events_entity", "entity_type", "entity_id"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[str] = mapped_column(String(64))
    from_status: Mapped[str | None] = mapped_column(String(24))
    to_status: Mapped[str] = mapped_column(String(24))
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at()


class AuditEvent(Base):
    """Append-only audit trail (UPDATE/DELETE blocked by trigger)."""

    __tablename__ = "audit_events"
    # No RETURNING: RLS lets users append audit rows but not read them back.
    __table_args__ = (
        Index("ix_audit_events_entity", "entity_type", "entity_id"),
        {"implicit_returning": False},
    )

    #: Client-generated UUID so inserts need neither RETURNING nor a sequence pre-fetch.
    id: Mapped[uuid.UUID] = uuid_pk()
    occurred_at: Mapped[datetime] = created_at()
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(64))
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    metadata_: Mapped[dict[str, Any]] = mapped_column("metadata", default=dict)
