"""Phase 5 integration tests: route authorisation inventory, headers, limits, logging hygiene, privacy, operations."""

import io
import json
import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from zema_api.config import get_settings
from zema_api.db import system_session
from zema_api.main import create_app
from zema_api.models import LibraryItem, MediaAsset, User, UserRole
from zema_api.observability import JsonFormatter
from zema_api.privacy import purge_expired_recordings
from zema_api.storage import storage_from_settings
from zema_audio.synthetic import melody, wav_bytes

pytestmark = pytest.mark.integration

#: Routes that are public by design. Everything else MUST reject an anonymous request.
NOTES = [(0.3, 0.6, 220.0), (0.9, 0.6, 246.94), (1.5, 0.8, 277.18), (2.8, 1.0, 246.94)]


def dev() -> dict[str, str]:
    return {"X-Zema-Dev-User": f"p5-{uuid.uuid4().hex[:12]}", "X-Zema-Dev-Name": "Phase5"}


def upload(client: TestClient, headers: dict[str, str], data: bytes, name: str = "melody.wav") -> Any:
    meta = {"title_en": "Test", "rights_status": "own-recording", "lyrics": {"am": "ቅዱስ"}}
    return client.post(
        "/api/v1/library/uploads",
        headers=headers,
        files={"file": (name, data, "application/octet-stream")},
        data={"metadata": json.dumps(meta)},
    )


PUBLIC = {
    ("GET", "/api/health"),
    ("GET", "/api/health/ready"),
    ("GET", "/api/v1/status"),
    ("GET", "/api/v1/meta"),
    ("GET", "/api/v1/academies"),
    ("GET", "/api/v1/academies/{academy_id}"),
    ("GET", "/api/v1/content/published"),
    ("GET", "/api/v1/content/published/{slug}"),
    # Authorised by a short-lived signed token in the query string instead of a header.
    ("GET", "/api/v1/media/{asset_id}/content"),
}


def make_user(client: TestClient, *roles: str) -> tuple[dict[str, str], uuid.UUID]:
    h = dev()
    me = client.get("/api/v1/me", headers=h)
    uid = uuid.UUID(me.json()["id"])
    with system_session() as db, db.begin():
        for r in roles:
            db.add(UserRole(user_id=uid, role=r))
    return h, uid


def _operations() -> list[tuple[str, str]]:
    """Every documented (method, path) of the API, from the generated OpenAPI schema."""
    paths = create_app().openapi()["paths"]
    return [
        (m.upper(), p)
        for p, ops in paths.items()
        for m in ops
        if m in {"get", "post", "put", "patch", "delete"}
    ]


def test_every_route_requires_authentication_unless_explicitly_public(
    db_env: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(
        "ZEMA_RATE_LIMIT_ENABLED", "false"
    )  # 90 anonymous probes would (rightly) trip the lockout
    get_settings.cache_clear()
    checked = 0
    with TestClient(create_app()) as client:
        for method, template in _operations():
            if (method, template) in PUBLIC:
                continue
            path = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), template)
            res = client.request(method, path, json={} if method in ("POST", "PUT", "PATCH") else None)
            assert res.status_code == 401, (
                f"{method} {template} answered {res.status_code} without credentials"
            )
            checked += 1
    assert checked >= 50


def test_every_public_route_is_documented(client: TestClient) -> None:
    assert set(_operations()) >= PUBLIC


def test_security_headers_correlation_ids_and_no_hsts_in_development(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'none'" in res.headers["Content-Security-Policy"]
    assert res.headers["Referrer-Policy"] == "no-referrer"
    assert "microphone=()" in res.headers["Permissions-Policy"]
    assert re.fullmatch(r"[0-9a-f]{32}", res.headers["X-Request-ID"])
    assert "Strict-Transport-Security" not in res.headers
    assert (
        client.get("/api/health", headers={"X-Request-ID": "trace-12345678"}).headers["X-Request-ID"]
        == "trace-12345678"
    )
    bad = client.get("/api/health", headers={"X-Request-ID": "bad id\r\nX-Evil: 1"})
    assert "X-Evil" not in bad.headers and re.fullmatch(r"[0-9a-f]{32}", bad.headers["X-Request-ID"])


def test_cors_is_restrictive(client: TestClient) -> None:
    ok = client.options(
        "/api/v1/me", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"}
    )
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    evil = client.options(
        "/api/v1/me", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"}
    )
    assert "access-control-allow-origin" not in evil.headers
    assert "access-control-allow-credentials" not in ok.headers


def test_oversized_json_bodies_are_refused_before_processing(client: TestClient, db_env: str) -> None:
    h, _ = make_user(client)
    big = {"data": "x" * (2 * 1024 * 1024)}
    res = client.put(
        f"/api/v1/studio/lyrics/{uuid.uuid4()}",
        headers=h,
        content=json.dumps(big),
    )
    assert res.status_code == 413


def test_cost_based_rate_limits_and_failed_authentication_lockout(client: TestClient, db_env: str) -> None:
    a, _ = make_user(client)
    b, _ = make_user(client)
    codes = [client.post("/api/v1/ai/test", headers=a).status_code for _ in range(62)]
    assert codes[:3] == [409, 409, 409]  # "no provider configured" until the budget of 60/hour is spent
    assert codes[-1] == 429
    limited = client.post("/api/v1/ai/test", headers=a)
    assert limited.status_code == 429 and int(limited.headers["Retry-After"]) > 0
    assert client.post("/api/v1/ai/test", headers=b).status_code == 409  # another account is unaffected
    assert client.get("/api/v1/me", headers=a).status_code == 200  # cheap reads are unaffected too
    bad = {"Authorization": "Bearer not-a-token"}
    seen = [client.get("/api/v1/me", headers=bad).status_code for _ in range(23)]
    assert seen[0] == 401 and seen[-1] == 429
    assert (
        client.get("/api/v1/me", headers=a).status_code == 200
    )  # a locked-out caller does not lock others out


def test_unhandled_errors_never_leak_details(client: TestClient) -> None:
    def boom() -> None:
        raise RuntimeError("secret-database-password=hunter2")

    client.app.add_api_route("/api/v1/test-boom", boom, methods=["GET"])  # type: ignore[attr-defined]
    res = client.get("/api/v1/test-boom")
    assert res.status_code == 500
    assert "hunter2" not in res.text and res.json()["detail"] == "Internal server error"
    assert res.json()["request_id"] == res.headers["X-Request-ID"]


def test_access_logs_contain_no_private_content(client: TestClient, db_env: str) -> None:
    records: list[str] = []

    class Capture(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            records.append(JsonFormatter().format(record))

    handler = Capture()
    log = logging.getLogger("zema.api.access")
    log.addHandler(handler)
    log.setLevel(logging.INFO)
    try:
        h, uid = make_user(client)
        item_id = uuid.uuid4()
        client.get(
            f"/api/v1/library/items/{item_id}?token=SECRET-TOKEN&lyrics=ቅዱስ",
            headers={**h, "Authorization": "Bearer SECRET-BEARER"},
        )
        client.put(
            f"/api/v1/studio/lyrics/{item_id}",
            headers=h,
            json={
                "language": "am",
                "doc": {"schema": "zema.lyrics/1", "lines": [{"text": "ሚስጥራዊ-ግጥም", "original": "ሚስጥራዊ-ግጥም"}]},
            },
        )
    finally:
        log.removeHandler(handler)
    joined = "\n".join(records)
    assert records and "route" in joined
    for secret in ("SECRET-TOKEN", "SECRET-BEARER", "ቅዱስ", "ሚስጥራዊ", str(item_id), str(uid), "Authorization"):
        assert secret not in joined, f"log leaked {secret!r}"
    assert "/api/v1/library/items/{item_id}" in joined  # the route template, not the concrete path


def test_user_cannot_touch_another_users_objects(client: TestClient, db_env: str) -> None:
    owner, _ = make_user(client)
    other, _ = make_user(client)
    doc = {"schema": "zema.lyrics/1", "lines": [{"id": "l1", "text": "a", "original": "a"}]}
    lid, cid = str(uuid.uuid4()), str(uuid.uuid4())
    assert (
        client.put(
            f"/api/v1/studio/lyrics/{lid}", headers=owner, json={"language": "am", "doc": doc}
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/studio/collections/{cid}", headers=owner, json={"name": "mine", "items": []}
        ).status_code
        == 200
    )
    assert client.delete(f"/api/v1/studio/lyrics/{lid}", headers=other).status_code == 404
    assert client.delete(f"/api/v1/studio/collections/{cid}", headers=other).status_code == 404
    assert (
        client.put(
            f"/api/v1/studio/collections/{cid}", headers=other, json={"name": "hijack", "items": []}
        ).status_code
        == 409
    )
    assert [c["name"] for c in client.get("/api/v1/studio/collections", headers=owner).json()] == ["mine"]
    for path in (
        f"/api/v1/jobs/{uuid.uuid4()}",
        f"/api/v1/library/items/{uuid.uuid4()}",
        f"/api/v1/analyses/{uuid.uuid4()}",
        f"/api/v1/shares/{uuid.uuid4()}",
    ):
        assert client.get(path, headers=other).status_code == 404


# ---- privacy --------------------------------------------------------------------------------------------------


def _wav() -> bytes:
    return wav_bytes(melody(NOTES, 22050, vibrato_cents=10), 22050)


def test_account_deletion_removes_personal_data_and_anonymises_the_account(
    storage_env: Path, client: TestClient
) -> None:
    h, uid = make_user(client, "instructor")
    friend, friend_id = make_user(client)
    assert (
        client.put(
            "/api/v1/studio/state", headers=h, json={"data": {"favorites": ["x"]}, "base_version": 0}
        ).status_code
        == 200
    )
    created = upload(client, h, _wav(), name="mine.wav")
    assert created.status_code == 201
    item = created.json()
    with system_session() as db:
        media = db.get(MediaAsset, uuid.UUID(item["id"])) or db.scalar(
            select(MediaAsset).where(MediaAsset.owner_id == uid)
        )
        key = media.storage_key  # type: ignore[union-attr]
    storage = storage_from_settings(get_settings())
    assert storage.get(key)
    draft = client.post(
        "/api/v1/content",
        headers=h,
        json={
            "kind": "exercise",
            "slug": f"gone-{uuid.uuid4().hex[:8]}",
            "title": {"en": "Draft"},
            "body": {"objective": "x"},
            "rights": {"holder": "me", "license": "owned", "statement": "mine"},
        },
    )
    assert draft.status_code == 201
    shared = client.post(
        "/api/v1/shares",
        headers=friend,
        json={"instructor": str(uid), "target_type": "library_item", "target_id": str(uuid.uuid4())},
    )
    assert (
        shared.status_code == 404
    )  # nothing of the friend's to share: instructors are findable only by explicit code

    assert client.request("DELETE", "/api/v1/me", headers=h, json={"confirm": "yes"}).status_code == 422
    assert (
        client.request("DELETE", "/api/v1/me", headers=h, json={"confirm": "DELETE MY ACCOUNT"}).status_code
        == 204
    )

    with system_session() as db:
        user = db.get(User, uid)
        assert user is not None and user.deleted_at is not None and user.email is None
        assert user.external_subject.startswith("deleted-")
        for table in (
            "library_items",
            "lyrics_documents",
            "learner_state",
            "profiles",
            "user_preferences",
            "user_roles",
        ):
            col = (
                "id"
                if table == "users"
                else (
                    "user_id"
                    if table in ("learner_state", "profiles", "user_preferences", "user_roles")
                    else "owner_id"
                )
            )
            assert (
                db.execute(text(f"SELECT count(*) FROM {table} WHERE {col} = :u"), {"u": uid}).scalar() == 0
            ), table
        assert (
            db.execute(text("SELECT count(*) FROM content_items WHERE owner_id = :u"), {"u": uid}).scalar()
            == 0
        )
        actions = [
            r[0] for r in db.execute(text("SELECT action FROM audit_events WHERE actor_id = :u"), {"u": uid})
        ]
        assert "account.delete" in actions
    with pytest.raises(Exception):  # noqa: B017, PT011 — the stored audio is gone
        storage.get(key)
    # The same identity can no longer see old data; signing in again creates a brand-new, empty account.
    fresh = client.get("/api/v1/me", headers=h)
    assert fresh.status_code == 200 and uuid.UUID(fresh.json()["id"]) != uid
    assert client.get("/api/v1/library/items", headers=h).json() == []
    assert client.get("/api/v1/studio/state", headers=h).json()["version"] == 0
    assert client.get("/api/v1/me", headers=friend).status_code == 200 and friend_id


def test_retention_policy_deletes_only_expired_recordings_of_users_who_chose_it(
    storage_env: Path, client: TestClient
) -> None:
    keep, keep_id = make_user(client)
    expire, expire_id = make_user(client)
    a = upload(client, keep, _wav(), name="keep.wav").json()
    b = upload(client, expire, _wav(), name="expire.wav").json()
    assert (
        client.put("/api/v1/me/preferences", headers=expire, json={"recording_retention_days": 30}).json()[
            "recording_retention_days"
        ]
        == 30
    )
    assert (
        client.put(
            "/api/v1/me/preferences", headers=expire, json={"recording_retention_days": 4000}
        ).status_code
        == 422
    )
    with system_session() as db, db.begin():
        db.execute(
            text("UPDATE library_items SET created_at = :t"), {"t": datetime.now(UTC) - timedelta(days=90)}
        )
    with system_session() as db, db.begin():
        removed = purge_expired_recordings(db, storage_from_settings(get_settings()))
    assert removed == 1
    assert client.get(f"/api/v1/library/items/{b['id']}", headers=expire).status_code == 404
    assert (
        client.get(f"/api/v1/library/items/{a['id']}", headers=keep).status_code == 200
    )  # no retention chosen: kept
    assert (
        client.put("/api/v1/me/preferences", headers=expire, json={"recording_retention_days": 0}).json()[
            "recording_retention_days"
        ]
        is None
    )
    assert keep_id and expire_id


# ---- operations -----------------------------------------------------------------------------------------------


def test_operations_status_is_admin_only_and_reports_alerts(client: TestClient, db_env: str) -> None:
    admin, _ = make_user(client, "admin")
    plain, _ = make_user(client)
    assert client.get("/api/v1/admin/ops", headers=plain).status_code == 403
    with system_session() as db, db.begin():
        db.execute(text("DELETE FROM worker_heartbeats"))
    ops = client.get("/api/v1/admin/ops", headers=admin).json()
    assert {"alerts", "api", "database", "queue", "workers", "storage", "thresholds"} <= set(ops)
    assert ops["database"]["ok"] is True and ops["storage"]["ok"] is True
    assert "no-live-worker" in ops["alerts"]
    with system_session() as db, db.begin():
        db.execute(
            text(
                "INSERT INTO worker_heartbeats (worker_id, info) VALUES ('test-worker', '{}'::jsonb) ON CONFLICT (worker_id) DO UPDATE SET seen_at = now()"
            )
        )
    ops = client.get("/api/v1/admin/ops", headers=admin).json()
    assert "no-live-worker" not in ops["alerts"] and ops["workers"][0]["worker"] == "test-worker"
    assert ops["api"]["requests"] > 0
    blob = json.dumps(ops)
    assert "@" not in blob  # no e-mail addresses or other personal content in operational data


def test_health_endpoints_report_dependencies(client: TestClient, db_env: str) -> None:
    ready = client.get("/api/health/ready")
    assert ready.status_code == 200 and ready.json()["checks"]["database"]["ok"] is True
    _ = (io, Any, LibraryItem)
