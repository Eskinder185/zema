"""Shared fixtures.

Unit tests need no services. Integration tests (``-m integration``) need
ZEMA_TEST_DATABASE_URL pointing at a disposable PostgreSQL database owned by a
NON-superuser role (superusers bypass row-level security). The database is
migrated down to base and back up to head at the start of the session.
"""

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from zema_api.config import get_settings
from zema_api.db import get_engine, get_sessionmaker

ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


def _env_value(name: str) -> str | None:
    if os.environ.get(name):
        return os.environ[name]
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            if line.startswith(f"{name}="):
                return line.split("=", 1)[1].strip() or None
    return None


def clear_caches() -> None:
    get_settings.cache_clear()
    get_engine.cache_clear()
    get_sessionmaker.cache_clear()


@pytest.fixture(autouse=True)
def isolated_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Default unit-test environment: no .env influence, dev auth on, unreachable services."""
    monkeypatch.chdir(Path(__file__).parent)  # keeps the repo .env out of pydantic-settings
    monkeypatch.setenv("ZEMA_ENV", "test")
    monkeypatch.setenv("ZEMA_AUTH_DEV_ENABLED", "true")
    monkeypatch.setenv("ZEMA_DATABASE_URL", "postgresql+psycopg://nobody:nothing@127.0.0.1:1/none")
    monkeypatch.setenv("ZEMA_DATABASE_CONNECT_TIMEOUT_S", "1")
    monkeypatch.setenv("ZEMA_REDIS_URL", "")
    for name in ("ZEMA_SUPABASE_URL", "ZEMA_SUPABASE_JWT_SECRET", "ZEMA_SUPABASE_JWKS_URL"):
        monkeypatch.delenv(name, raising=False)
    clear_caches()
    yield
    clear_caches()


@pytest.fixture(scope="session")
def test_database_url() -> str:
    url = _env_value("ZEMA_TEST_DATABASE_URL")
    if not url:
        pytest.skip("ZEMA_TEST_DATABASE_URL is not set (see TESTING.md)")
    return url


@pytest.fixture(scope="session")
def migrated_database(test_database_url: str) -> str:
    from alembic import command
    from sqlalchemy import create_engine, text

    from zema_api.migrations_info import alembic_config

    engine = create_engine(test_database_url)
    with engine.connect() as conn:
        role = conn.execute(
            text("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user")
        ).scalar()
    engine.dispose()
    assert role is False, (
        "Integration tests must run as a non-superuser without BYPASSRLS (RLS would be skipped)"
    )

    previous = os.environ.get("ZEMA_DATABASE_URL")
    os.environ["ZEMA_DATABASE_URL"] = test_database_url
    get_settings.cache_clear()
    try:
        cfg = alembic_config()
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")
        from zema_api.db import system_session
        from zema_api.seed import seed_catalog

        get_engine.cache_clear()
        get_sessionmaker.cache_clear()
        with system_session() as db, db.begin():
            seed_catalog(db, get_settings().resolved_content_dir())
    finally:
        if previous is None:
            os.environ.pop("ZEMA_DATABASE_URL", None)
        else:
            os.environ["ZEMA_DATABASE_URL"] = previous
        clear_caches()
    return test_database_url


@pytest.fixture
def db_env(migrated_database: str, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv("ZEMA_DATABASE_URL", migrated_database)
    clear_caches()
    return migrated_database


@pytest.fixture
def client() -> Iterator[TestClient]:
    from zema_api.main import create_app

    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def storage_env(db_env: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Database plus an isolated local media store and the PostgreSQL job queue."""
    monkeypatch.setenv("ZEMA_STORAGE_LOCAL_ROOT", str(tmp_path / "storage"))
    monkeypatch.setenv("ZEMA_QUEUE_BACKEND", "postgres")
    get_settings.cache_clear()
    return tmp_path / "storage"
