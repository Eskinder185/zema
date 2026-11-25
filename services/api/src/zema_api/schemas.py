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
    updated_at: datetime


class PreferencesUpdate(BaseModel):
    language: Language | None = None
    theme: Theme | None = None
    reduced_motion: bool | None = None
    high_contrast: bool | None = None
    large_text: bool | None = None


JobType = Literal["diagnostics.ping", "audio.selftest"]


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
    result: dict[str, Any] | None
    error: str | None
    queued_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
