"""Users, profiles, preferences, roles and vocal profiles (user-owned; RLS protected)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from zema_api.models.base import Base, created_at, in_check, updated_at, uuid_pk

AUTH_PROVIDERS = ("supabase", "dev")
EXPERIENCE_LEVELS = ("none", "some", "experienced", "choir", "instructor")
ROLES = ("learner", "instructor", "content-editor", "reviewer", "admin")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("auth_provider", "external_subject"),
        CheckConstraint(in_check("auth_provider", AUTH_PROVIDERS), name="auth_provider"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    auth_provider: Mapped[str] = mapped_column(String(20))
    external_subject: Mapped[str] = mapped_column(String(255))
    email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    profile: Mapped["Profile | None"] = relationship(back_populates="user", uselist=False)
    preferences: Mapped["UserPreferences | None"] = relationship(back_populates="user", uselist=False)


class UserRole(Base):
    __tablename__ = "user_roles"
    __table_args__ = (CheckConstraint(in_check("role", ROLES), name="role"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(32), primary_key=True)
    granted_at: Mapped[datetime] = created_at()
    granted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint(
            f"experience_level IS NULL OR {in_check('experience_level', EXPERIENCE_LEVELS)}",
            name="experience",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name: Mapped[str | None] = mapped_column(String(120))
    experience_level: Mapped[str | None] = mapped_column(String(20))
    goals: Mapped[list[Any]] = mapped_column(default=list)
    preferred_academy_id: Mapped[str | None] = mapped_column(ForeignKey("academies.id", ondelete="SET NULL"))
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()

    user: Mapped[User] = relationship(back_populates="profile")


class UserPreferences(Base):
    __tablename__ = "user_preferences"
    __table_args__ = (
        CheckConstraint(in_check("language", ("en", "am")), name="language"),
        CheckConstraint(in_check("theme", ("system", "light", "dark")), name="theme"),
        CheckConstraint(
            "recording_retention_days IS NULL OR recording_retention_days BETWEEN 1 AND 3650",
            name="retention",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    #: Imported recordings older than this many days are deleted automatically
    #: (NULL = keep until deleted by the user).
    recording_retention_days: Mapped[int | None] = mapped_column(SmallInteger)
    language: Mapped[str] = mapped_column(String(8), default="en", server_default="en")
    theme: Mapped[str] = mapped_column(String(8), default="system", server_default="system")
    reduced_motion: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    high_contrast: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    large_text: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    preferred_input_label: Mapped[str | None] = mapped_column(String(255))
    updated_at: Mapped[datetime] = updated_at()

    user: Mapped[User] = relationship(back_populates="preferences")


class VocalProfile(Base):
    """A range measurement. Never a definitive voice classification (see music-engine guardrails)."""

    __tablename__ = "vocal_profiles"
    __table_args__ = (
        CheckConstraint(in_check("confidence", ("insufficient", "low", "moderate")), name="confidence"),
        CheckConstraint(
            "lowest_midi IS NULL OR highest_midi IS NULL OR lowest_midi <= highest_midi", name="range"
        ),
        Index("ix_vocal_profiles_user_measured", "user_id", "measured_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    lowest_midi: Mapped[int | None] = mapped_column(SmallInteger)
    highest_midi: Mapped[int | None] = mapped_column(SmallInteger)
    comfortable_low_midi: Mapped[int | None] = mapped_column(SmallInteger)
    comfortable_high_midi: Mapped[int | None] = mapped_column(SmallInteger)
    speaking_midi: Mapped[float | None] = mapped_column(Float)
    stability_cents: Mapped[float | None] = mapped_column(Float)
    matching_error_cents: Mapped[float | None] = mapped_column(Float)
    details: Mapped[dict[str, Any]] = mapped_column(default=dict)
    candidates: Mapped[list[Any]] = mapped_column(default=list)
    confidence: Mapped[str] = mapped_column(String(16))
    voiced_sample_count: Mapped[int] = mapped_column(default=0)
    algorithm_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("analysis_algorithms.id", ondelete="RESTRICT"))
    measured_at: Mapped[datetime] = created_at()
