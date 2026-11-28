"""Public API schemas. These names are exported to TypeScript via OpenAPI (packages/contracts)."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    environment: str
    time: datetime


class CheckResult(BaseModel):
    ok: bool
    detail: str | None = None


class ReadinessResponse(BaseModel):
    status: Literal["ok", "degraded"]
    checks: dict[str, CheckResult]


class AuthMeta(BaseModel):
    dev_enabled: bool
    supabase_configured: bool


class MetaResponse(BaseModel):
    name: str
    version: str
    environment: str
    auth: AuthMeta
    storage_backend: str
    job_types: list[str]


class LocalizedText(BaseModel):
    en: str
    am: str


class AcademyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    sort_order: int
    instrument_id: str
    name: dict[str, str]
    tagline: dict[str, str]
    focus_areas: list[dict[str, str]]
    levels: list[str]
    curriculum_status: str
    lessons_planned_phase: int


class MeResponse(BaseModel):
    id: uuid.UUID
    auth_provider: str
    email: str | None
    display_name: str | None
    roles: list[str]
    created_at: datetime


Language = Literal["en", "am"]
Theme = Literal["system", "light", "dark"]


class PreferencesRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    language: Language
    theme: Theme
    reduced_motion: bool
    high_contrast: bool
    large_text: bool
    recording_retention_days: int | None = None
    updated_at: datetime


class PreferencesUpdate(BaseModel):
    language: Language | None = None
    theme: Theme | None = None
    reduced_motion: bool | None = None
    high_contrast: bool | None = None
    large_text: bool | None = None
    #: Imported recordings older than this many days are deleted automatically (1-3650). Send 0 to keep them.
    recording_retention_days: int | None = Field(default=None, ge=0, le=3650)


JobType = Literal["diagnostics.ping", "audio.selftest"]
"""Job types clients may create directly (analysis jobs are created by uploads)."""


class JobCreate(BaseModel):
    type: JobType
    payload: dict[str, Any] = Field(default_factory=dict)


class JobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: str
    status: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    attempts: int
    max_attempts: int
    progress: int
    stage: str | None
    cancel_requested: bool
    result: dict[str, Any] | None
    error: str | None
    queued_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


# ----------------------------------------------------------------- Phase 2

Context = Literal["devotional-mezmur", "liturgical-zema", "other", "unspecified"]
RightsStatus = Literal["own-recording", "permission-granted", "public-domain", "personal-use-only", "unknown"]


class LibraryItemMeta(BaseModel):
    title_am: str | None = Field(default=None, max_length=300)
    title_en: str | None = Field(default=None, max_length=300)
    alt_titles: list[str] = Field(default_factory=list, max_length=20)
    transliteration: str | None = Field(default=None, max_length=300)
    performer: str | None = Field(default=None, max_length=200)
    language: str | None = Field(default=None, max_length=16)
    category: str | None = Field(default=None, max_length=64)
    difficulty: int | None = Field(default=None, ge=1, le=5)
    context: Context = "unspecified"
    source_attribution: str | None = Field(default=None, max_length=2000)
    external_url: str | None = Field(default=None, max_length=500, pattern=r"^https://")
    rights_status: RightsStatus = "unknown"
    lyrics: dict[str, str] = Field(default_factory=dict)
    teacher_notes: str | None = Field(default=None, max_length=4000)
    adaptation_allowed: bool = True


class LibraryItemPatch(BaseModel):
    title_am: str | None = Field(default=None, max_length=300)
    title_en: str | None = Field(default=None, max_length=300)
    alt_titles: list[str] | None = Field(default=None, max_length=20)
    transliteration: str | None = Field(default=None, max_length=300)
    performer: str | None = Field(default=None, max_length=200)
    language: str | None = Field(default=None, max_length=16)
    category: str | None = Field(default=None, max_length=64)
    difficulty: int | None = Field(default=None, ge=1, le=5)
    context: Context | None = None
    source_attribution: str | None = Field(default=None, max_length=2000)
    external_url: str | None = Field(default=None, max_length=500, pattern=r"^https://")
    rights_status: RightsStatus | None = None
    lyrics: dict[str, str] | None = None
    teacher_notes: str | None = Field(default=None, max_length=4000)
    adaptation_allowed: bool | None = None


class LibraryItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title_am: str | None
    title_en: str | None
    alt_titles: list[str]
    transliteration: str | None
    performer: str | None
    language: str | None
    category: str | None
    difficulty: int | None
    context: str
    source_attribution: str | None
    external_url: str | None
    rights_status: str
    lyrics: dict[str, str]
    teacher_notes: str | None
    adaptation_allowed: bool
    visibility: str
    processing_status: str
    media_asset_id: uuid.UUID | None
    playback_asset_id: uuid.UUID | None
    latest_analysis_id: uuid.UUID | None
    latest_job_id: uuid.UUID | None
    original_filename: str | None = None
    duration_s: float | None = None
    size_bytes: int | None = None
    created_at: datetime
    updated_at: datetime


class DuplicateUpload(BaseModel):
    detail: str
    existing_item_id: uuid.UUID


class MediaUrl(BaseModel):
    url: str
    expires_at: datetime
    content_type: str


class AnalysisRead(BaseModel):
    id: uuid.UUID
    media_asset_id: uuid.UUID
    reliable: bool
    verification_status: str
    config_hash: str | None
    frame_count: int
    sample_rate: int
    hop_length: int
    summary: dict[str, Any]
    report: dict[str, Any]
    created_at: datetime
    superseded_by_id: uuid.UUID | None


class MelodyVersionCreate(BaseModel):
    operations: list[dict[str, Any]] = Field(max_length=5000)
    label: str | None = Field(default=None, max_length=120)
    variant_label: str | None = Field(default=None, max_length=120)
    parent_version: int | None = None


class MelodyVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    contour_id: uuid.UUID
    version: int
    parent_version: int | None
    label: str | None
    variant_label: str | None
    status: Literal["draft", "approved"]
    operations: list[dict[str, Any]]
    created_at: datetime
    approved_at: datetime | None


class VocalProfileCreate(BaseModel):
    observed_low_midi: float | None = Field(default=None, ge=20, le=110)
    observed_high_midi: float | None = Field(default=None, ge=20, le=110)
    comfortable_low_midi: int | None = Field(default=None, ge=20, le=110)
    comfortable_high_midi: int | None = Field(default=None, ge=20, le=110)
    speaking_midi: float | None = Field(default=None, ge=20, le=110)
    stability_cents: float | None = Field(default=None, ge=0, le=2000)
    matching_error_cents: float | None = Field(default=None, ge=0, le=1200)
    confidence: Literal["insufficient", "low", "moderate"]
    candidates: list[dict[str, Any]] = Field(default_factory=list, max_length=6)
    voiced_sample_count: int = Field(default=0, ge=0)
    details: dict[str, Any] = Field(default_factory=dict)


class VocalProfileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    lowest_midi: int | None
    highest_midi: int | None
    comfortable_low_midi: int | None
    comfortable_high_midi: int | None
    speaking_midi: float | None
    stability_cents: float | None
    matching_error_cents: float | None
    confidence: str
    candidates: list[dict[str, Any]]
    details: dict[str, Any]
    measured_at: datetime


class ScorePayload(BaseModel):
    algorithm_key: str = Field(max_length=64)
    algorithm_version: str = Field(max_length=32)
    status: Literal["scored", "insufficient-evidence"]
    overall: float | None = Field(default=None, ge=0, le=100)
    coverage: float = Field(ge=0, le=1)
    dimensions: dict[str, float | None] = Field(default_factory=dict)
    reasons: list[str] = Field(default_factory=list, max_length=10)
    findings: list[dict[str, Any]] = Field(default_factory=list, max_length=200)


class PracticeSessionCreate(BaseModel):
    library_item_id: uuid.UUID | None = None
    reference_contour_id: uuid.UUID | None = None
    melody_version_id: uuid.UUID | None = None
    exercise_key: str | None = Field(default=None, max_length=64)
    academy_id: str | None = Field(default=None, max_length=32)
    mode: Literal["guided", "assessment", "exercise", "warmup", "voice-discovery"]
    transposition_semitones: float = Field(default=0, ge=-24, le=24)
    speed: float = Field(default=1, ge=0.25, le=2)
    started_at: datetime
    ended_at: datetime
    latency_ms: float | None = Field(default=None, ge=0, le=2000)
    latency_source: str | None = Field(default=None, max_length=32)
    input_device_label: str | None = Field(default=None, max_length=255)
    client_sample_rate: int | None = Field(default=None, ge=8000, le=192000)
    config_hash: str | None = Field(default=None, max_length=32)
    score: ScorePayload | None = None


class PracticeSessionRead(BaseModel):
    id: uuid.UUID
    library_item_id: uuid.UUID | None
    exercise_key: str | None
    mode: str | None
    transposition_semitones: float
    speed: float
    started_at: datetime
    ended_at: datetime | None
    config_hash: str | None
    status: str | None
    overall: float | None
    coverage: float | None
    algorithm: str | None
    dimensions: dict[str, Any]
