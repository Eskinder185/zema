"""Versioned algorithms and immutable reference analysis artifacts."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import Base, created_at, in_check, uuid_pk

ALGORITHM_KINDS = ("pitch", "onset", "beat", "scoring", "alignment", "range")


class AnalysisAlgorithm(Base):
    """Registry of every algorithm version whose output is persisted (key + semver)."""

    __tablename__ = "analysis_algorithms"
    __table_args__ = (
        UniqueConstraint("key", "version"),
        CheckConstraint(in_check("kind", ALGORITHM_KINDS), name="kind"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    key: Mapped[str] = mapped_column(String(64))
    version: Mapped[str] = mapped_column(String(32))
    kind: Mapped[str] = mapped_column(String(16))
    parameters: Mapped[dict[str, Any]] = mapped_column(default=dict)
    description: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at()
    deprecated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReferencePitchContour(Base):
    """Immutable analysis artifact. Re-analysis creates a new row and sets ``superseded_by_id``
    on the old one; practice sessions keep pointing at the contour they were scored against."""

    __tablename__ = "reference_pitch_contours"
    __table_args__ = (
        CheckConstraint(
            in_check("verification_status", ("automatic-unverified", "reviewed", "approved")),
            name="verification",
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    mezmur_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("mezmur_versions.id", ondelete="RESTRICT"), index=True
    )
    media_asset_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("media_assets.id", ondelete="RESTRICT"))
    algorithm_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("analysis_algorithms.id", ondelete="RESTRICT"))
    sample_rate: Mapped[int] = mapped_column(Integer)
    hop_length: Mapped[int] = mapped_column(Integer)
    frame_count: Mapped[int] = mapped_column(Integer)
    #: Object-storage key of the frame data (times/f0/voicing), e.g. compressed .npz.
    data_storage_key: Mapped[str] = mapped_column(String(512))
    summary: Mapped[dict[str, Any]] = mapped_column(default=dict)
    #: NULL for platform references; the importing learner for personal imports (RLS).
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    config_hash: Mapped[str | None] = mapped_column(String(32))
    reliable: Mapped[bool] = mapped_column(default=False, server_default="false")
    verification_status: Mapped[str] = mapped_column(
        String(24), default="automatic-unverified", server_default="automatic-unverified"
    )
    report: Mapped[dict[str, Any]] = mapped_column(default=dict)
    waveform_storage_key: Mapped[str | None] = mapped_column(String(512))
    created_at: Mapped[datetime] = created_at()
    superseded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_pitch_contours.id", ondelete="RESTRICT")
    )


class ReferenceMelodyVersion(Base):
    """Non-destructive melody edit (ordered operations over the extracted contour)."""

    __tablename__ = "reference_melody_versions"
    __table_args__ = (
        UniqueConstraint("contour_id", "version"),
        CheckConstraint(in_check("status", ("draft", "approved")), name="status"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    contour_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("reference_pitch_contours.id", ondelete="CASCADE")
    )
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    parent_version: Mapped[int | None] = mapped_column(Integer)
    label: Mapped[str | None] = mapped_column(String(120))
    #: Alternate valid version name (e.g. an instructor-approved melodic variant).
    variant_label: Mapped[str | None] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")
    operations: Mapped[list[Any]] = mapped_column(default=list)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    approved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at()
