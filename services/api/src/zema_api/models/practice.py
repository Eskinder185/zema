"""Practice sessions, metrics, mistakes, recommendations, achievements and favorites."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import Base, created_at, in_check, uuid_pk


class PracticeSession(Base):
    __tablename__ = "practice_sessions"
    __table_args__ = (
        CheckConstraint(in_check("status", ("in-progress", "completed", "abandoned")), name="status"),
        CheckConstraint("ended_at IS NULL OR ended_at >= started_at", name="timing"),
        Index("ix_practice_sessions_user_started", "user_id", "started_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    academy_id: Mapped[str | None] = mapped_column(ForeignKey("academies.id", ondelete="SET NULL"))
    exercise_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("exercises.id", ondelete="SET NULL"))
    mezmur_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("mezmur_versions.id", ondelete="RESTRICT")
    )
    #: The exact reference artifact scored against — preserved even after re-analysis.
    reference_contour_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_pitch_contours.id", ondelete="RESTRICT")
    )
    status: Mapped[str] = mapped_column(String(16), default="in-progress")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    client_sample_rate: Mapped[int | None] = mapped_column(Integer)
    input_device_label: Mapped[str | None] = mapped_column(String(255))
    latency_ms: Mapped[float | None] = mapped_column(Float)
    latency_source: Mapped[str | None] = mapped_column(String(32))
    recording_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media_assets.id", ondelete="SET NULL")
    )
    library_item_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("library_items.id", ondelete="SET NULL")
    )
    melody_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_melody_versions.id", ondelete="RESTRICT")
    )
    exercise_key: Mapped[str | None] = mapped_column(String(64))
    mode: Mapped[str | None] = mapped_column(String(16))
    transposition_semitones: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    speed: Mapped[float] = mapped_column(Float, default=1, server_default="1")
    scoring_config_hash: Mapped[str | None] = mapped_column(String(32), index=True)


class PerformanceMetric(Base):
    """Immutable score produced by a specific scoring algorithm version."""

    __tablename__ = "performance_metrics"
    __table_args__ = (
        CheckConstraint("overall IS NULL OR (overall >= 0 AND overall <= 100)", name="overall"),
        CheckConstraint(in_check("status", ("scored", "insufficient-evidence")), name="status"),
        CheckConstraint("status <> 'scored' OR overall IS NOT NULL", name="scored_has_overall"),
        CheckConstraint("coverage >= 0 AND coverage <= 1", name="coverage"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_sessions.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scoring_algorithm_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("analysis_algorithms.id", ondelete="RESTRICT")
    )
    status: Mapped[str] = mapped_column(String(24), default="scored", server_default="scored")
    overall: Mapped[float | None] = mapped_column(Float)
    reasons: Mapped[list[Any]] = mapped_column(default=list)
    dimensions: Mapped[dict[str, Any]] = mapped_column(default=dict)
    coverage: Mapped[float] = mapped_column(Float)
    computed_at: Mapped[datetime] = created_at()


class MistakeEvent(Base):
    __tablename__ = "mistake_events"
    __table_args__ = (CheckConstraint("end_s >= start_s", name="timing"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_sessions.id", ondelete="CASCADE"), index=True
    )
    metric_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("performance_metrics.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(32))
    start_s: Mapped[float] = mapped_column(Float)
    end_s: Mapped[float] = mapped_column(Float)
    magnitude: Mapped[float] = mapped_column(Float)
    detail: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Recommendation(Base):
    __tablename__ = "recommendations"
    __table_args__ = (
        CheckConstraint(in_check("source", ("rule", "instructor", "ai")), name="source"),
        Index("ix_recommendations_user_created", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    source: Mapped[str] = mapped_column(String(16))
    kind: Mapped[str] = mapped_column(String(48))
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)
    generator_version: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = created_at()
    dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Achievement(Base):
    __tablename__ = "achievements"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    academy_id: Mapped[str | None] = mapped_column(ForeignKey("academies.id", ondelete="SET NULL"))
    name: Mapped[dict[str, Any]] = mapped_column()
    description: Mapped[dict[str, Any]] = mapped_column()
    criteria: Mapped[dict[str, Any]] = mapped_column(default=dict)


class UserAchievement(Base):
    __tablename__ = "user_achievements"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    achievement_id: Mapped[str] = mapped_column(
        ForeignKey("achievements.id", ondelete="CASCADE"), primary_key=True
    )
    awarded_at: Mapped[datetime] = created_at()
    evidence: Mapped[dict[str, Any]] = mapped_column(default=dict)


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (
        CheckConstraint(in_check("target_type", ("mezmur", "exercise", "lesson")), name="target_type"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    target_type: Mapped[str] = mapped_column(String(16), primary_key=True)
    target_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at()
