"""Content catalog: academies, pathways, courses, lessons, exercises, media, rights, mezmur, instruments."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import PUBLICATION_STATUSES, Base, created_at, in_check, updated_at, uuid_pk

REVIEW_STATUSES = ("approximation-published", "requires-expert-definition", "expert-reviewed")
LICENSES = (
    "owned",
    "licensed",
    "permission-granted",
    "public-domain",
    "cc-by",
    "cc-by-sa",
    "user-private",
)


def _publication_check() -> CheckConstraint:
    return CheckConstraint(in_check("publication_status", PUBLICATION_STATUSES), name="publication_status")


class Instrument(Base):
    __tablename__ = "instruments"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    family: Mapped[str] = mapped_column(String(32))
    name: Mapped[dict[str, Any]] = mapped_column()
    description: Mapped[dict[str, Any] | None] = mapped_column()
    string_count: Mapped[int | None] = mapped_column(SmallInteger)
    analysis: Mapped[list[Any]] = mapped_column(default=list)


class InstrumentTuningProfile(Base):
    __tablename__ = "instrument_tuning_profiles"
    __table_args__ = (CheckConstraint(in_check("review_status", REVIEW_STATUSES), name="review_status"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    instrument_id: Mapped[str] = mapped_column(ForeignKey("instruments.id", ondelete="CASCADE"), index=True)
    qenet: Mapped[str | None] = mapped_column(String(32))
    #: Per-string targets, e.g. [{"string": 1, "midi_offset": 0}] relative to a chosen tonic.
    string_targets: Mapped[list[Any] | None] = mapped_column()
    review_status: Mapped[str] = mapped_column(String(40))
    version: Mapped[int] = mapped_column(SmallInteger, default=1)
    notes: Mapped[str | None] = mapped_column(Text)


class Academy(Base):
    __tablename__ = "academies"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    sort_order: Mapped[int] = mapped_column(SmallInteger)
    instrument_id: Mapped[str] = mapped_column(ForeignKey("instruments.id", ondelete="RESTRICT"))
    name: Mapped[dict[str, Any]] = mapped_column()
    tagline: Mapped[dict[str, Any]] = mapped_column()
    focus_areas: Mapped[list[Any]] = mapped_column(default=list)
    levels: Mapped[list[Any]] = mapped_column(default=list)
    curriculum_status: Mapped[str] = mapped_column(String(40))
    lessons_planned_phase: Mapped[int] = mapped_column(SmallInteger)
    updated_at: Mapped[datetime] = updated_at()


class LearningPathway(Base):
    __tablename__ = "learning_pathways"
    __table_args__ = (_publication_check(),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    audience: Mapped[str] = mapped_column(String(32))
    name: Mapped[dict[str, Any]] = mapped_column()
    summary: Mapped[dict[str, Any]] = mapped_column()
    steps: Mapped[list[Any]] = mapped_column(default=list)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
    publication_status: Mapped[str] = mapped_column(String(24), default="draft")


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (UniqueConstraint("academy_id", "slug"), _publication_check())

    id: Mapped[uuid.UUID] = uuid_pk()
    academy_id: Mapped[str] = mapped_column(ForeignKey("academies.id", ondelete="RESTRICT"), index=True)
    slug: Mapped[str] = mapped_column(String(120))
    title: Mapped[dict[str, Any]] = mapped_column()
    description: Mapped[dict[str, Any] | None] = mapped_column()
    level: Mapped[str] = mapped_column(String(32))
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
    publication_status: Mapped[str] = mapped_column(String(24), default="draft")
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class Lesson(Base):
    __tablename__ = "lessons"
    __table_args__ = (UniqueConstraint("course_id", "slug"), _publication_check())

    id: Mapped[uuid.UUID] = uuid_pk()
    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    slug: Mapped[str] = mapped_column(String(120))
    title: Mapped[dict[str, Any]] = mapped_column()
    #: Ordered multilingual content blocks: [{"type": "text", "en": "...", "am": "...", "gez": "..."}].
    body: Mapped[list[Any]] = mapped_column(default=list)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
    version: Mapped[int] = mapped_column(Integer, default=1)
    publication_status: Mapped[str] = mapped_column(String(24), default="draft")
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class ContentRight(Base):
    """Documented rights/permission for any media or text. Required before reference audio is published."""

    __tablename__ = "content_rights"
    __table_args__ = (
        CheckConstraint(in_check("license", LICENSES), name="license"),
        CheckConstraint(
            "valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from", name="validity"
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    holder_name: Mapped[str] = mapped_column(String(255))
    license: Mapped[str] = mapped_column(String(32))
    attribution: Mapped[str | None] = mapped_column(Text)
    permission_document_key: Mapped[str | None] = mapped_column(String(512))
    territory: Mapped[str | None] = mapped_column(String(64))
    allows_redistribution: Mapped[bool] = mapped_column(Boolean, default=False)
    allows_analysis: Mapped[bool] = mapped_column(Boolean, default=False)
    valid_from: Mapped[date | None] = mapped_column(Date)
    valid_until: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    verified_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at()


class MediaAsset(Base):
    __tablename__ = "media_assets"
    __table_args__ = (
        CheckConstraint(in_check("kind", ("audio", "image", "video", "document")), name="kind"),
        CheckConstraint(in_check("visibility", ("private", "unlisted", "public")), name="visibility"),
        CheckConstraint(
            "owner_id IS NOT NULL OR rights_id IS NOT NULL", name="platform_media_requires_rights"
        ),
        CheckConstraint(
            in_check("variant", ("original", "playback", "recording", "artifact")), name="variant"
        ),
        Index("ix_media_assets_owner_created", "owner_id", "created_at"),
        Index(
            "uq_media_assets_owner_checksum",
            "owner_id",
            "checksum_sha256",
            unique=True,
            postgresql_where=text("variant = 'original' AND deleted_at IS NULL AND owner_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    #: NULL for platform content; set for learner uploads (private by default).
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))
    storage_key: Mapped[str] = mapped_column(String(512), unique=True)
    content_type: Mapped[str] = mapped_column(String(127))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    checksum_sha256: Mapped[str] = mapped_column(String(64))
    duration_s: Mapped[float | None] = mapped_column(Float)
    sample_rate: Mapped[int | None] = mapped_column(Integer)
    visibility: Mapped[str] = mapped_column(String(16), default="private", server_default="private")
    rights_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("content_rights.id", ondelete="RESTRICT"))
    variant: Mapped[str] = mapped_column(String(16), default="original", server_default="original")
    derived_from_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media_assets.id", ondelete="CASCADE")
    )
    original_filename: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = created_at()
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Mezmur(Base):
    __tablename__ = "mezmurs"
    __table_args__ = (
        _publication_check(),
        CheckConstraint(
            "liturgical_mode IS NULL OR " + in_check("liturgical_mode", ("geez", "ezel", "araray")),
            name="mode",
        ),
        CheckConstraint("difficulty BETWEEN 1 AND 5", name="difficulty"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    slug: Mapped[str] = mapped_column(String(160), unique=True)
    title: Mapped[dict[str, Any]] = mapped_column()
    description: Mapped[dict[str, Any] | None] = mapped_column()
    tags: Mapped[list[Any]] = mapped_column(default=list)
    liturgical_mode: Mapped[str | None] = mapped_column(String(16))
    difficulty: Mapped[int] = mapped_column(SmallInteger, default=1)
    publication_status: Mapped[str] = mapped_column(String(24), default="draft")
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class MezmurVersion(Base):
    """A specific arrangement/recording. Reference audio requires documented rights."""

    __tablename__ = "mezmur_versions"
    __table_args__ = (
        UniqueConstraint("mezmur_id", "version_label"),
        CheckConstraint(
            "reference_audio_id IS NULL OR rights_id IS NOT NULL", name="reference_requires_rights"
        ),
        Index(
            "uq_mezmur_versions_one_current",
            "mezmur_id",
            unique=True,
            postgresql_where=text("is_current"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    mezmur_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("mezmurs.id", ondelete="RESTRICT"), index=True)
    version_label: Mapped[str] = mapped_column(String(64))
    reference_audio_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("media_assets.id", ondelete="RESTRICT")
    )
    rights_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("content_rights.id", ondelete="RESTRICT"))
    tonic_midi: Mapped[float | None] = mapped_column(Float)
    tempo_bpm: Mapped[float | None] = mapped_column(Float)
    is_current: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = created_at()


class MezmurLyrics(Base):
    __tablename__ = "mezmur_lyrics"
    __table_args__ = (
        UniqueConstraint("mezmur_version_id", "language", "kind"),
        CheckConstraint(in_check("language", ("am", "gez", "en")), name="language"),
        CheckConstraint(in_check("script", ("Ethi", "Latn")), name="script"),
        CheckConstraint(in_check("kind", ("original", "transliteration", "translation")), name="kind"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    mezmur_version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("mezmur_versions.id", ondelete="CASCADE"))
    language: Mapped[str] = mapped_column(String(8))
    script: Mapped[str] = mapped_column(String(8))
    kind: Mapped[str] = mapped_column(String(20))
    full_text: Mapped[str] = mapped_column(Text)
    rights_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("content_rights.id", ondelete="RESTRICT"))


class LyricSegment(Base):
    """Timestamped lyric line on the mezmur version's reference timeline (seconds)."""

    __tablename__ = "lyric_segments"
    __table_args__ = (
        UniqueConstraint("lyrics_id", "seq"),
        CheckConstraint("start_s >= 0 AND end_s > start_s", name="timing"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    lyrics_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("mezmur_lyrics.id", ondelete="CASCADE"))
    seq: Mapped[int] = mapped_column(Integer)
    start_s: Mapped[float] = mapped_column(Float)
    end_s: Mapped[float] = mapped_column(Float)
    text: Mapped[str] = mapped_column(Text)


class RhythmPattern(Base):
    __tablename__ = "rhythm_patterns"
    __table_args__ = (CheckConstraint(in_check("review_status", REVIEW_STATUSES), name="review_status"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    instrument_id: Mapped[str] = mapped_column(ForeignKey("instruments.id", ondelete="RESTRICT"), index=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    name: Mapped[dict[str, Any]] = mapped_column()
    meter: Mapped[str] = mapped_column(String(16))
    default_tempo_bpm: Mapped[float] = mapped_column(Float)
    #: [{"beat": 1.0, "stroke": "open-low"}] in beats from the bar start.
    events: Mapped[list[Any]] = mapped_column(default=list)
    review_status: Mapped[str] = mapped_column(String(40))
    version: Mapped[int] = mapped_column(SmallInteger, default=1)


class Exercise(Base):
    __tablename__ = "exercises"
    __table_args__ = (
        CheckConstraint(
            in_check("kind", ("pitch-match", "sing-along", "rhythm", "tuning", "listening", "range-test")),
            name="kind",
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    lesson_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("lessons.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(20))
    config: Mapped[dict[str, Any]] = mapped_column(default=dict)
    reference_contour_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_pitch_contours.id", ondelete="RESTRICT")
    )
    rhythm_pattern_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("rhythm_patterns.id", ondelete="RESTRICT")
    )
    scoring_algorithm_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("analysis_algorithms.id", ondelete="RESTRICT")
    )
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
