"""Personal mezmur library (private by default; RLS by owner)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import Base, created_at, in_check, updated_at, uuid_pk

CONTEXTS = ("devotional-mezmur", "liturgical-zema", "other", "unspecified")
RIGHTS_STATUSES = ("own-recording", "permission-granted", "public-domain", "personal-use-only", "unknown")
PROCESSING_STATUSES = ("none", "queued", "processing", "ready", "unreliable", "failed")
VISIBILITY = ("private", "submitted-for-review")


class LibraryItem(Base):
    __tablename__ = "library_items"
    __table_args__ = (
        CheckConstraint(in_check("context", CONTEXTS), name="context"),
        CheckConstraint(in_check("rights_status", RIGHTS_STATUSES), name="rights_status"),
        CheckConstraint(in_check("processing_status", PROCESSING_STATUSES), name="processing_status"),
        CheckConstraint(in_check("visibility", VISIBILITY), name="visibility"),
        CheckConstraint("difficulty IS NULL OR difficulty BETWEEN 1 AND 5", name="difficulty"),
        CheckConstraint("media_asset_id IS NOT NULL OR external_url IS NOT NULL", name="has_media_or_link"),
        Index("ix_library_items_owner_created", "owner_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    media_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media_assets.id", ondelete="SET NULL")
    )
    playback_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media_assets.id", ondelete="SET NULL")
    )
    title_am: Mapped[str | None] = mapped_column(String(300))
    title_en: Mapped[str | None] = mapped_column(String(300))
    alt_titles: Mapped[list[Any]] = mapped_column(default=list)
    transliteration: Mapped[str | None] = mapped_column(String(300))
    performer: Mapped[str | None] = mapped_column(String(200))
    language: Mapped[str | None] = mapped_column(String(16))
    category: Mapped[str | None] = mapped_column(String(64))
    difficulty: Mapped[int | None] = mapped_column(SmallInteger)
    context: Mapped[str] = mapped_column(String(24), default="unspecified", server_default="unspecified")
    source_attribution: Mapped[str | None] = mapped_column(Text)
    #: Attribution / authorised external playback only — never downloaded or analysed.
    external_url: Mapped[str | None] = mapped_column(String(500))
    rights_status: Mapped[str] = mapped_column(String(24), default="unknown", server_default="unknown")
    lyrics: Mapped[dict[str, Any]] = mapped_column(default=dict)
    teacher_notes: Mapped[str | None] = mapped_column(Text)
    #: Instructors may disable transposition/speed adaptation (e.g. formal liturgical zema).
    adaptation_allowed: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    visibility: Mapped[str] = mapped_column(String(24), default="private", server_default="private")
    processing_status: Mapped[str] = mapped_column(String(16), default="none", server_default="none")
    latest_analysis_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_pitch_contours.id", ondelete="SET NULL")
    )
    latest_job_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("processing_jobs.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
