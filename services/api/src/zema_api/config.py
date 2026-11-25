"""Runtime configuration. All settings come from ZEMA_* environment variables (see .env.example)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["development", "test", "staging", "production"]
NON_PRODUCTION: frozenset[str] = frozenset({"development", "test"})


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

    # Jobs ---------------------------------------------------------------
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
        if self.storage_backend == "s3" and not self.s3_bucket:
            raise ValueError("ZEMA_S3_BUCKET is required when ZEMA_STORAGE_BACKEND=s3")
        return self

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and (self.supabase_jwt_secret or self.supabase_jwks_url))

    @property
    def supabase_issuer(self) -> str | None:
        return f"{self.supabase_url.rstrip('/')}/auth/v1" if self.supabase_url else None

    def resolved_content_dir(self) -> Path:
        if self.content_dir:
            return self.content_dir
        return Path(__file__).resolve().parents[4] / "content"


@lru_cache
def get_settings() -> Settings:
    return Settings()
