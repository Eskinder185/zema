"""Runtime configuration. All settings come from ZEMA_* environment variables (see .env.example)."""

import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["development", "test", "staging", "production"]
NON_PRODUCTION: frozenset[str] = frozenset({"development", "test"})
_DEV_SIGNING_KEY = secrets.token_bytes(32)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ZEMA_", env_file=".env", extra="ignore")

    env: Environment = "development"
    database_url: str = "postgresql+psycopg://zema:zema@localhost:5432/zema"
    #: Bounds connection attempts so health checks fail fast instead of hanging.
    database_connect_timeout_s: int = 5
    redis_url: str | None = "redis://localhost:6379/0"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"]
    )

    # Authentication -----------------------------------------------------
    #: Local development identity via X-Zema-Dev-User. Refused outside development/test.
    auth_dev_enabled: bool = False
    supabase_url: str | None = None
    supabase_jwt_secret: SecretStr | None = None
    supabase_jwks_url: str | None = None
    supabase_audience: str = "authenticated"

    # Storage ------------------------------------------------------------
    storage_backend: Literal["local", "s3"] = "local"
    storage_local_root: Path = Path(".storage")
    s3_bucket: str | None = None
    s3_endpoint_url: str | None = None
    s3_region: str = "auto"
    s3_access_key_id: SecretStr | None = None
    s3_secret_access_key: SecretStr | None = None

    # Uploads ------------------------------------------------------------
    max_upload_mb: int = 50
    max_audio_duration_s: int = 900
    #: HMAC key for short-lived signed media URLs. Required outside development/test.
    media_signing_key: SecretStr | None = None
    media_url_ttl_s: int = 900

    # Optional AI provider proxy ----------------------------------------
    #: Encrypts stored provider API keys (Fernet key derived from this secret).
    #: Required outside development/test.
    ai_secret_key: SecretStr | None = None
    #: Allow server-side calls to private/loopback addresses (development with a local model only).
    ai_allow_private_endpoints: bool = False
    ai_request_timeout_s: float = 30.0
    ai_max_response_bytes: int = 200_000

    # Hardening and observability ---------------------------------------
    #: Per-principal, cost-based request limits (in-process: one API replica, or add an edge limiter).
    rate_limit_enabled: bool = True
    #: Trust X-Forwarded-For for the client address (ONLY when a reverse proxy you control sets it).
    trusted_proxy: bool = False
    #: JSON bodies above this size are refused with 413 (uploads use their own streaming limit).
    max_json_body_kb: int = 1024
    log_format: Literal["json", "text"] = "json"
    log_level: str = "INFO"

    # Jobs ---------------------------------------------------------------
    #: "postgres" (SKIP LOCKED polling; no extra service) or "redis" (Streams consumer group).
    queue_backend: Literal["postgres", "redis"] = "postgres"
    #: Run each job in a separate process with a timeout (recommended; disable only in tests).
    job_isolation: bool = True
    job_timeout_s: int = 900
    worker_concurrency: int = 1
    #: Device for optional neural providers (none ship by default): cpu | cuda.
    worker_device: Literal["cpu", "cuda"] = "cpu"
    job_stream: str = "zema:jobs"
    job_group: str = "zema-workers"
    job_max_attempts: int = 3
    job_visibility_timeout_s: int = 300

    content_dir: Path | None = None

    @model_validator(mode="after")
    def _guard_environment(self) -> "Settings":
        if self.auth_dev_enabled and self.env not in NON_PRODUCTION:
            raise ValueError("ZEMA_AUTH_DEV_ENABLED must never be true in staging or production")
        if self.env == "production":
            if any(o == "*" for o in self.cors_origins):
                raise ValueError("Wildcard CORS origins are not allowed in production")
            if "zema:zema@" in self.database_url:
                raise ValueError("Default development database credentials are not allowed in production")
        if self.env not in NON_PRODUCTION and self.media_signing_key is None:
            raise ValueError("ZEMA_MEDIA_SIGNING_KEY is required in staging and production")
        if self.env not in NON_PRODUCTION and self.ai_secret_key is None:
            raise ValueError("ZEMA_AI_SECRET_KEY is required in staging and production")
        if self.ai_allow_private_endpoints and self.env not in NON_PRODUCTION:
            raise ValueError("ZEMA_AI_ALLOW_PRIVATE_ENDPOINTS must never be true in staging or production")
        if self.queue_backend == "redis" and not self.redis_url:
            raise ValueError("ZEMA_REDIS_URL is required when ZEMA_QUEUE_BACKEND=redis")
        if self.storage_backend == "s3" and not self.s3_bucket:
            raise ValueError("ZEMA_S3_BUCKET is required when ZEMA_STORAGE_BACKEND=s3")
        return self

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and (self.supabase_jwt_secret or self.supabase_jwks_url))

    @property
    def supabase_issuer(self) -> str | None:
        return f"{self.supabase_url.rstrip('/')}/auth/v1" if self.supabase_url else None

    def signing_key(self) -> bytes:
        if self.media_signing_key is not None:
            return self.media_signing_key.get_secret_value().encode()
        # Development/test only (enforced by the validator): stable per process.
        return _DEV_SIGNING_KEY

    def ai_fernet_key(self) -> bytes:
        import base64
        import hashlib

        material = (
            self.ai_secret_key.get_secret_value().encode() if self.ai_secret_key else self.signing_key()
        )
        return base64.urlsafe_b64encode(hashlib.sha256(b"zema-ai-key:" + material).digest())

    def resolved_content_dir(self) -> Path:
        if self.content_dir:
            return self.content_dir
        return Path(__file__).resolve().parents[4] / "content"


@lru_cache
def get_settings() -> Settings:
    return Settings()
