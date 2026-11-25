"""Unit tests: no database or Redis required."""

import time
import uuid
from pathlib import Path

import fakeredis
import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from zema_api.auth import get_principal, verify_supabase_token
from zema_api.config import Settings, get_settings
from zema_api.jobs.queue import RedisJobQueue
from zema_api.storage import LocalStorage, StorageError, validate_key

# ---------------------------------------------------------------- config


def test_dev_auth_is_refused_outside_development() -> None:
    for env in ("staging", "production"):
        with pytest.raises(ValidationError, match="never be true"):
            Settings(env=env, auth_dev_enabled=True, database_url="postgresql+psycopg://u:p@db/x")


def test_production_rejects_wildcard_cors_and_default_credentials() -> None:
    with pytest.raises(ValidationError, match="Wildcard"):
        Settings(
            env="production",
            auth_dev_enabled=False,
            cors_origins=["*"],
            database_url="postgresql+psycopg://u:p@db/x",
        )
    with pytest.raises(ValidationError, match="Default development database"):
        Settings(
            env="production", auth_dev_enabled=False, database_url="postgresql+psycopg://zema:zema@db/zema"
        )


def test_s3_backend_requires_bucket() -> None:
    with pytest.raises(ValidationError, match="S3_BUCKET"):
        Settings(storage_backend="s3")


# ---------------------------------------------------------------- health


def test_liveness(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["environment"] == "test"
    assert res.headers["x-content-type-options"] == "nosniff"


def test_readiness_reports_unavailable_dependencies(client: TestClient) -> None:
    res = client.get("/api/health/ready")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "degraded"
    assert body["checks"]["database"]["ok"] is False
    assert body["checks"]["queue"]["ok"] is False
    ui = client.get("/api/v1/status")
    assert ui.status_code == 200
    assert ui.json()["status"] == "degraded"


def test_meta_reports_auth_configuration(client: TestClient) -> None:
    body = client.get("/api/v1/meta").json()
    assert body["auth"] == {"dev_enabled": True, "supabase_configured": False}
    assert "audio.selftest" in body["job_types"]


def test_protected_endpoints_require_authentication(client: TestClient) -> None:
    assert client.get("/api/v1/me").status_code == 401
    assert client.post("/api/v1/jobs", json={"type": "diagnostics.ping"}).status_code == 401


def test_openapi_exports_contract_schemas(client: TestClient) -> None:
    schemas = client.get("/api/openapi.json").json()["components"]["schemas"]
    for name in (
        "HealthResponse",
        "ReadinessResponse",
        "MetaResponse",
        "MeResponse",
        "PreferencesRead",
        "PreferencesUpdate",
        "AcademyRead",
        "JobCreate",
        "JobRead",
    ):
        assert name in schemas


# ---------------------------------------------------------------- auth


def test_dev_header_rejected_when_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(env="development", auth_dev_enabled=False)
    with pytest.raises(HTTPException) as exc:
        get_principal(settings=settings, x_zema_dev_user="abcdefgh-1234")
    assert exc.value.status_code == 401


def test_dev_header_validates_subject() -> None:
    settings = get_settings()
    with pytest.raises(HTTPException):
        get_principal(settings=settings, x_zema_dev_user="bad subject!")
    principal = get_principal(settings=settings, x_zema_dev_user="abcdefgh-1234", x_zema_dev_name="Tester")
    assert principal is not None
    assert (principal.provider, principal.subject, principal.display_name) == (
        "dev",
        "abcdefgh-1234",
        "Tester",
    )


def test_anonymous_request_has_no_principal() -> None:
    assert get_principal(settings=get_settings()) is None


SECRET = "test-secret-with-enough-length-for-hs256-0123456789"


def _supabase_settings() -> Settings:
    return Settings(env="test", supabase_url="https://example.supabase.co", supabase_jwt_secret=SECRET)


def _token(**overrides: object) -> str:
    claims: dict[str, object] = {
        "sub": str(uuid.uuid4()),
        "aud": "authenticated",
        "iss": "https://example.supabase.co/auth/v1",
        "exp": int(time.time()) + 600,
        "email": "learner@example.com",
    }
    claims.update(overrides)
    return jwt.encode(claims, SECRET, algorithm="HS256")


def test_supabase_token_verification_accepts_valid_token() -> None:
    principal = verify_supabase_token(_token(), _supabase_settings())
    assert principal.provider == "supabase"
    assert principal.email == "learner@example.com"


@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": int(time.time()) - 3600},
        {"aud": "anon"},
        {"iss": "https://attacker.example/auth/v1"},
    ],
)
def test_supabase_token_verification_rejects_bad_claims(overrides: dict[str, object]) -> None:
    with pytest.raises(HTTPException) as exc:
        verify_supabase_token(_token(**overrides), _supabase_settings())
    assert exc.value.status_code == 401


def test_supabase_token_rejects_wrong_signature() -> None:
    forged = jwt.encode(
        {"sub": "x", "aud": "authenticated", "exp": int(time.time()) + 60}, "other-secret-" * 4
    )
    with pytest.raises(HTTPException):
        verify_supabase_token(forged, _supabase_settings())


def test_supabase_not_configured_rejects_bearer_tokens() -> None:
    with pytest.raises(HTTPException):
        get_principal(settings=get_settings(), authorization=f"Bearer {_token()}")


# ---------------------------------------------------------------- storage


def test_local_storage_roundtrip(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    stored = storage.put("users/abc/take-1.webm", b"hello", "audio/webm")
    assert stored.size_bytes == 5
    assert stored.checksum_sha256.startswith("2cf24dba")
    assert storage.exists("users/abc/take-1.webm")
    assert storage.get("users/abc/take-1.webm") == b"hello"
    storage.delete("users/abc/take-1.webm")
    assert not storage.exists("users/abc/take-1.webm")


@pytest.mark.parametrize("key", ["../etc/passwd", "/abs/path", "a//b", "a/../../b", "", "a b"])
def test_storage_rejects_unsafe_keys(key: str, tmp_path: Path) -> None:
    with pytest.raises(StorageError):
        validate_key(key)
    with pytest.raises(StorageError):
        LocalStorage(tmp_path).put(key, b"x", "text/plain")


# ---------------------------------------------------------------- queue


def test_queue_delivers_acks_and_reclaims() -> None:
    redis = fakeredis.FakeRedis()
    queue = RedisJobQueue(redis, "test:jobs", "workers", visibility_timeout_s=0)
    queue.ensure_group()
    queue.ensure_group()  # idempotent
    job_id = uuid.uuid4()
    queue.enqueue(job_id)

    first = queue.read("consumer-a", block_ms=10)
    assert [m.job_id for m in first] == [job_id]
    assert queue.pending_count() == 1

    # consumer-a "crashes" without acking; consumer-b reclaims after the visibility timeout.
    reclaimed = queue.read("consumer-b", block_ms=10)
    assert len(reclaimed) == 1
    assert reclaimed[0].job_id == job_id
    assert reclaimed[0].reclaimed

    queue.ack(reclaimed[0].message_id)
    assert queue.pending_count() == 0
    assert queue.read("consumer-b", block_ms=10) == []
