"""Integration tests against a real PostgreSQL database (``pytest -m integration``)."""

import uuid

import fakeredis
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from zema_api.db import get_sessionmaker, set_user_context, system_session
from zema_api.jobs.queue import RedisJobQueue
from zema_api.models import (
    AuditEvent,
    PerformanceMetric,
    PracticeSession,
    ProcessingJob,
    User,
    UserPreferences,
)

pytestmark = pytest.mark.integration


def dev_headers(subject: str | None = None) -> dict[str, str]:
    return {"X-Zema-Dev-User": subject or f"test-{uuid.uuid4().hex[:12]}", "X-Zema-Dev-Name": "Integration"}


def test_readiness_database_ok(db_env: str, client: TestClient) -> None:
    body = client.get("/api/health/ready").json()
    assert body["checks"]["database"]["ok"] is True, body
    assert "head" in body["checks"]["database"]["detail"]


def test_seeded_academies(db_env: str, client: TestClient) -> None:
    res = client.get("/api/v1/academies")
    assert res.status_code == 200
    assert [a["id"] for a in res.json()] == ["mezmur", "kebero", "tsenatsil", "begena", "krar"]
    assert res.json()[0]["name"]["native"] == "መዝሙር"


def test_dev_user_provisioning_and_preferences_roundtrip(db_env: str, client: TestClient) -> None:
    headers = dev_headers()
    me = client.get("/api/v1/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["auth_provider"] == "dev"
    assert me.json()["roles"] == ["learner"]
    assert (
        client.get("/api/v1/me", headers=headers).json()["id"] == me.json()["id"]
    )  # idempotent provisioning

    put = client.put(
        "/api/v1/me/preferences", headers=headers, json={"language": "am", "high_contrast": True}
    )
    assert put.status_code == 200, put.text
    got = client.get("/api/v1/me/preferences", headers=headers).json()
    assert (got["language"], got["high_contrast"], got["theme"]) == ("am", True, "system")

    bad = client.put("/api/v1/me/preferences", headers=headers, json={"language": "fr"})
    assert bad.status_code == 422


def test_row_level_security_isolates_users(db_env: str, client: TestClient) -> None:
    a = client.get("/api/v1/me", headers=dev_headers()).json()["id"]
    b = client.get("/api/v1/me", headers=dev_headers()).json()["id"]
    session = get_sessionmaker()()
    try:
        set_user_context(session, uuid.UUID(a))
        visible_users = {str(u) for u in session.scalars(select(User.id))}
        assert visible_users == {a}
        assert session.get(UserPreferences, uuid.UUID(b)) is None
        # Writing another user's row is rejected by the WITH CHECK clause.
        session.add(UserPreferences(user_id=uuid.UUID(b), language="am"))
        with pytest.raises(DBAPIError):
            session.flush()
        session.rollback()

        set_user_context(session, None)  # anonymous
        assert list(session.scalars(select(User.id))) == []
        assert list(session.scalars(select(AuditEvent.id))) == []  # audit trail is system-only
    finally:
        session.close()


def test_historic_results_are_immutable(db_env: str, client: TestClient) -> None:
    user_id = uuid.UUID(client.get("/api/v1/me", headers=dev_headers()).json()["id"])
    with system_session() as db:
        with db.begin():
            algo_id = db.execute(
                text("SELECT id FROM analysis_algorithms WHERE key='zema.pitch-accuracy'")
            ).scalar()
            practice = PracticeSession(user_id=user_id, started_at=db.execute(text("SELECT now()")).scalar())
            db.add(practice)
            db.flush()
            metric = PerformanceMetric(
                session_id=practice.id,
                user_id=user_id,
                scoring_algorithm_id=algo_id,
                overall=80.0,
                coverage=0.9,
                dimensions={},
            )
            db.add(metric)
        with pytest.raises(DBAPIError, match="immutable"), db.begin():
            db.execute(text("UPDATE performance_metrics SET overall = 99 WHERE id = :id"), {"id": metric.id})
        with db.begin():
            before = db.execute(text("SELECT count(*) FROM audit_events")).scalar()
            # No UPDATE/DELETE policy exists, so RLS matches zero rows even for system contexts;
            # the append-only trigger additionally guards roles that bypass RLS.
            assert db.execute(text("DELETE FROM audit_events")).rowcount == 0
            assert db.execute(text("UPDATE audit_events SET action = 'x'")).rowcount == 0
            assert db.execute(text("SELECT count(*) FROM audit_events")).scalar() == before
        # Scoring algorithms referenced by results cannot be deleted.
        with pytest.raises(DBAPIError), db.begin():
            db.execute(text("DELETE FROM analysis_algorithms WHERE id = :id"), {"id": algo_id})


def test_job_lifecycle_through_worker(
    db_env: str, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from zema_worker.worker import Worker

    queue = RedisJobQueue(fakeredis.FakeRedis(), "it:jobs", "it-workers", visibility_timeout_s=300)
    monkeypatch.setattr("zema_api.routers.jobs.queue_from_settings", lambda: queue)
    headers = dev_headers()

    created = client.post(
        "/api/v1/jobs", headers=headers, json={"type": "audio.selftest", "payload": {"frequency_hz": 196}}
    )
    assert created.status_code == 202, created.text
    job_id = created.json()["id"]
    assert created.json()["status"] == "queued"

    worker = Worker(queue, get_sessionmaker(), consumer="test")
    messages = queue.read("test", block_ms=10)
    assert [str(m.job_id) for m in messages] == [job_id]
    assert worker.process(messages[0]) == "succeeded"
    assert worker.process(messages[0]) == "succeeded"  # duplicate delivery is a no-op

    job = client.get(f"/api/v1/jobs/{job_id}", headers=headers).json()
    assert job["status"] == "succeeded"
    assert job["attempts"] == 1
    assert job["result"]["synthetic"] is True
    assert job["result"]["passed"] is True
    assert abs(job["result"]["error_cents"]) < 20

    # Another user cannot see the job.
    assert client.get(f"/api/v1/jobs/{job_id}", headers=dev_headers()).status_code == 404


def test_worker_marks_invalid_payload_failed_without_retry(
    db_env: str, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from zema_worker.worker import Worker

    queue = RedisJobQueue(fakeredis.FakeRedis(), "it2:jobs", "it2-workers")
    monkeypatch.setattr("zema_api.routers.jobs.queue_from_settings", lambda: queue)
    headers = dev_headers()
    job_id = client.post(
        "/api/v1/jobs", headers=headers, json={"type": "audio.selftest", "payload": {"frequency_hz": 5}}
    ).json()["id"]
    worker = Worker(queue, get_sessionmaker(), consumer="t2")
    assert worker.process(queue.read("t2", block_ms=10)[0]) == "failed"
    with system_session() as db:
        job = db.get(ProcessingJob, uuid.UUID(job_id))
        assert job is not None
        assert job.attempts == 1
        assert "frequency_hz" in (job.error or "")
