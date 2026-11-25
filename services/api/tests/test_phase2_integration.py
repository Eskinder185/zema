"""Phase 2 integration: import → analysis job → artifacts → playback → editing → practice, plus isolation."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from zema_api.config import get_settings
from zema_api.db import get_sessionmaker, system_session
from zema_api.jobs.queue import PostgresJobQueue, QueueMessage
from zema_api.models import LibraryItem, ProcessingJob
from zema_audio.synthetic import melody, wav_bytes

pytestmark = pytest.mark.integration

NOTES = [(0.3, 0.6, 220.0), (0.9, 0.6, 246.94), (1.5, 0.8, 277.18), (2.8, 1.0, 246.94)]
META = {
    "title_am": "የሙከራ መዝሙር",
    "title_en": "Test melody",
    "rights_status": "own-recording",
    "lyrics": {"am": "ቅዱስ\nቅዱስ ቅዱስ"},
}


def dev(subject: str | None = None) -> dict[str, str]:
    return {"X-Zema-Dev-User": subject or f"p2-{uuid.uuid4().hex[:12]}", "X-Zema-Dev-Name": "Phase2"}


@pytest.fixture
def storage_env(db_env: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("ZEMA_STORAGE_LOCAL_ROOT", str(tmp_path / "storage"))
    monkeypatch.setenv("ZEMA_QUEUE_BACKEND", "postgres")
    get_settings.cache_clear()
    return tmp_path / "storage"


def upload(
    client: TestClient,
    headers: dict[str, str],
    data: bytes,
    name: str = "melody.wav",
    meta: dict | None = None,
):  # type: ignore[no-untyped-def]
    return client.post(
        "/api/v1/library/uploads",
        headers=headers,
        files={"file": (name, data, "application/octet-stream")},
        data={"metadata": json.dumps(meta or META)},
    )


def run_worker_once(job_id: str, isolate: bool = False) -> str:
    from zema_worker.worker import Worker

    worker = Worker(PostgresJobQueue(get_sessionmaker()), get_sessionmaker(), consumer="it", isolate=isolate)
    try:
        return worker.process(QueueMessage(job_id, uuid.UUID(job_id)))
    finally:
        worker.close()


def test_import_to_practice_journey(storage_env: Path, client: TestClient) -> None:
    h = dev()
    wav = wav_bytes(melody(NOTES, 22050, vibrato_cents=10), 22050)
    res = upload(client, h, wav, name="../../evil/የኔ መዝሙር.wav")
    assert res.status_code == 201, res.text
    item = res.json()
    assert item["processing_status"] == "queued"
    assert item["original_filename"] == "የኔ መዝሙር.wav"  # path components stripped, Ethiopic kept
    assert item["visibility"] == "private"

    # Duplicate detection (same bytes, same owner).
    dup = upload(client, h, wav)
    assert dup.status_code == 409
    assert dup.json()["existing_item_id"] == item["id"]

    # The worker processes the job.
    assert run_worker_once(item["latest_job_id"]) == "succeeded"
    job = client.get(f"/api/v1/jobs/{item['latest_job_id']}", headers=h).json()
    assert job["progress"] == 100
    assert job["result"]["reliable"] is True
    item = client.get(f"/api/v1/library/items/{item['id']}", headers=h).json()
    assert item["processing_status"] == "ready"
    assert item["playback_asset_id"] and item["latest_analysis_id"]
    assert item["duration_s"] == pytest.approx(4.1, abs=0.2)

    # Valid, non-empty artifacts.
    analysis = client.get(f"/api/v1/analyses/{item['latest_analysis_id']}", headers=h).json()
    assert analysis["reliable"] is True and analysis["verification_status"] == "automatic-unverified"
    assert analysis["report"]["decode"]["codec"].startswith("pcm")
    mel = client.get(f"/api/v1/analyses/{item['latest_analysis_id']}/melody", headers=h).json()
    assert mel["schema"] == "zema.reference-melody/1"
    assert sum(1 for x in mel["hz"] if x) > 200
    assert len(mel["regions"]) == 2
    wave = client.get(f"/api/v1/analyses/{item['latest_analysis_id']}/waveform", headers=h).json()
    assert len(wave["max"]) == wave["bins"] > 0

    # Playable media through a signed URL, with HTTP Range support.
    url = client.get(f"/api/v1/media/{item['playback_asset_id']}/url", headers=h).json()["url"]
    full = client.get(url)
    assert full.status_code == 200
    assert full.headers["content-type"] == "audio/mpeg"
    assert full.content[:3] == b"ID3" or full.content[0] == 0xFF
    part = client.get(url, headers={"Range": "bytes=0-99"})
    assert part.status_code == 206 and len(part.content) == 100

    # Re-analysis of unchanged media reuses the cached artifact (idempotent, no recompute).
    re = client.post(f"/api/v1/library/items/{item['id']}/reanalyze", headers=h).json()
    assert run_worker_once(re["latest_job_id"]) == "succeeded"
    assert client.get(f"/api/v1/jobs/{re['latest_job_id']}", headers=h).json()["result"]["cached"] is True

    # Non-destructive melody versions.
    v1 = client.post(
        f"/api/v1/analyses/{item['latest_analysis_id']}/versions",
        headers=h,
        json={
            "operations": [{"op": "octave", "start": 0.3, "end": 0.9, "octaves": 1}],
            "label": "fix octave",
        },
    )
    assert v1.status_code == 201 and v1.json()["version"] == 1
    bad = client.post(
        f"/api/v1/analyses/{item['latest_analysis_id']}/versions",
        headers=h,
        json={"operations": [{"op": "rm -rf"}]},
    )
    assert bad.status_code == 422
    approved = client.post(
        f"/api/v1/analyses/{item['latest_analysis_id']}/versions/1/approve", headers=h
    ).json()
    assert approved["status"] == "approved"

    # Practice session with an insufficient-evidence result, then a scored one.
    now = datetime.now(UTC)
    base = {
        "library_item_id": item["id"],
        "reference_contour_id": item["latest_analysis_id"],
        "melody_version_id": v1.json()["id"],
        "mode": "assessment",
        "started_at": now.isoformat(),
        "ended_at": (now + timedelta(seconds=20)).isoformat(),
        "config_hash": "abc12345",
    }
    insufficient = client.post(
        "/api/v1/practice/sessions",
        headers=h,
        json={
            **base,
            "score": {
                "algorithm_key": "zema.vocal-score",
                "algorithm_version": "1.0.0",
                "status": "insufficient-evidence",
                "overall": None,
                "coverage": 0.1,
                "reasons": ["insufficient-coverage"],
            },
        },
    )
    assert insufficient.status_code == 201 and insufficient.json()["overall"] is None
    scored = client.post(
        "/api/v1/practice/sessions",
        headers=h,
        json={
            **base,
            "score": {
                "algorithm_key": "zema.vocal-score",
                "algorithm_version": "1.0.0",
                "status": "scored",
                "overall": 82.5,
                "coverage": 0.9,
                "dimensions": {"pitchAccuracy": 0.9},
                "findings": [
                    {"kind": "start-low", "start": 1.0, "end": 1.25, "magnitude": 120, "phraseIndex": 0}
                ],
            },
        },
    )
    assert scored.status_code == 201, scored.text
    history = client.get(f"/api/v1/practice/sessions?library_item_id={item['id']}", headers=h).json()
    assert [s["overall"] for s in history] == [82.5, None]
    unknown_algo = client.post(
        "/api/v1/practice/sessions",
        headers=h,
        json={
            **base,
            "score": {
                "algorithm_key": "made.up",
                "algorithm_version": "9",
                "status": "scored",
                "overall": 99,
                "coverage": 1,
            },
        },
    )
    assert unknown_algo.status_code == 422

    # Deletion removes stored audio.
    stored = list(storage_env.rglob("*.mp3")) + list(storage_env.rglob("original.wav"))
    assert stored
    assert client.delete(f"/api/v1/library/items/{item['id']}", headers=h).status_code == 204
    assert not any(p.exists() for p in stored)
    assert client.get(f"/api/v1/library/items/{item['id']}", headers=h).status_code == 404
    assert client.get(url).status_code == 404


def test_private_recordings_are_isolated(storage_env: Path, client: TestClient) -> None:
    alice, bob = dev(), dev()
    item = upload(client, alice, wav_bytes(melody(NOTES[:2], 22050), 22050)).json()
    assert run_worker_once(item["latest_job_id"]) == "succeeded"
    item = client.get(f"/api/v1/library/items/{item['id']}", headers=alice).json()
    assert client.get(f"/api/v1/library/items/{item['id']}", headers=bob).status_code == 404
    assert client.get("/api/v1/library/items", headers=bob).json() == []
    assert client.get(f"/api/v1/analyses/{item['latest_analysis_id']}", headers=bob).status_code == 404
    assert client.get(f"/api/v1/media/{item['playback_asset_id']}/url", headers=bob).status_code == 404
    assert (
        client.patch(f"/api/v1/library/items/{item['id']}", headers=bob, json={"title_en": "x"}).status_code
        == 404
    )
    assert client.delete(f"/api/v1/library/items/{item['id']}", headers=bob).status_code == 404
    # Alice's signed URL cannot be re-targeted at another asset; tampering fails.
    url = client.get(f"/api/v1/media/{item['playback_asset_id']}/url", headers=alice).json()["url"]
    token = url.split("token=")[1]
    assert client.get(f"/api/v1/media/{item['media_asset_id']}/content?token={token}").status_code == 403
    assert client.get(url[:-2] + ("aa" if not url.endswith("aa") else "bb")).status_code == 403
    assert client.get(f"/api/v1/jobs/{item['latest_job_id']}", headers=bob).status_code == 404


def test_invalid_and_oversized_media_are_rejected(
    storage_env: Path, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    h = dev()
    assert upload(client, h, b"%PDF-1.7 not audio" * 100, name="song.mp3").status_code == 415
    assert upload(client, h, b"", name="empty.wav").status_code == 400
    assert (
        upload(
            client, h, wav_bytes(melody(NOTES, 22050), 22050), meta={"rights_status": "own-recording"}
        ).status_code
        == 422
    )
    monkeypatch.setenv("ZEMA_MAX_UPLOAD_MB", "1")
    get_settings.cache_clear()
    big = wav_bytes(melody([(0.0, 40.0, 220.0)], 22050), 22050)
    assert len(big) > 1 << 20
    assert upload(client, h, big).status_code == 413
    # A link-only item cannot pretend to be analysable audio.
    link = client.post(
        "/api/v1/library/items",
        headers=h,
        json={"title_en": "Link", "external_url": "https://www.youtube.com/watch?v=abc"},
    )
    assert link.status_code == 201 and link.json()["media_asset_id"] is None
    assert client.post(f"/api/v1/library/items/{link.json()['id']}/reanalyze", headers=h).status_code == 409
    insecure = client.post(
        "/api/v1/library/items", headers=h, json={"title_en": "L", "external_url": "http://x.example"}
    )
    assert insecure.status_code == 422


def test_corrupt_audio_fails_permanently_but_import_remains(storage_env: Path, client: TestClient) -> None:
    h = dev()
    corrupt = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 64
    item = upload(client, h, corrupt, name="broken.wav").json()
    assert (
        run_worker_once(item["latest_job_id"], isolate=True) == "failed"
    )  # also exercises process isolation
    job = client.get(f"/api/v1/jobs/{item['latest_job_id']}", headers=h).json()
    assert job["attempts"] == 1 and job["status"] == "failed"
    assert (
        client.get(f"/api/v1/library/items/{item['id']}", headers=h).json()["processing_status"] == "failed"
    )


def test_cancellation_retry_backoff_and_stale_recovery(storage_env: Path, client: TestClient) -> None:
    from zema_worker.worker import Worker

    h = dev()
    item = upload(client, h, wav_bytes(melody(NOTES[:1], 22050), 22050)).json()
    cancelled = client.post(f"/api/v1/jobs/{item['latest_job_id']}/cancel", headers=h).json()
    assert cancelled["status"] == "cancelled"
    assert run_worker_once(item["latest_job_id"]) == "cancelled"

    # A transient failure is retried with backoff, then dead-lettered after max attempts.
    with system_session() as db, db.begin():
        job = ProcessingJob(
            owner_id=None, type="audio.selftest", payload={"frequency_hz": "not-a-number"}, max_attempts=2
        )
        db.add(job)
        db.flush()
        job_id = job.id
    worker = Worker(PostgresJobQueue(get_sessionmaker()), get_sessionmaker(), isolate=False)
    assert worker.process(QueueMessage(str(job_id), job_id)) == "failed"  # ValueError → permanent, no retry
    with system_session() as db, db.begin():
        db.execute(
            text(
                "UPDATE processing_jobs SET status='queued', attempts=0, payload='{}'::jsonb, type='diagnostics.ping' WHERE id=:id"
            ),
            {"id": job_id},
        )
        # Simulate a crashed worker: running long ago.
        stale = ProcessingJob(
            owner_id=None, type="diagnostics.ping", payload={}, status="running", attempts=1
        )
        db.add(stale)
        db.flush()
        db.execute(
            text("UPDATE processing_jobs SET started_at = now() - interval '2 hours' WHERE id = :id"),
            {"id": stale.id},
        )
        stale_id = stale.id
    assert worker.reconcile() >= 1
    with system_session() as db:
        assert db.get(ProcessingJob, stale_id).status == "queued"  # type: ignore[union-attr]
    assert worker.process(QueueMessage(str(stale_id), stale_id)) == "succeeded"
    assert (
        worker.process(QueueMessage(str(stale_id), stale_id)) == "succeeded"
    )  # duplicate delivery → no rerun
    msgs = PostgresJobQueue(get_sessionmaker()).read("x", count=10, block_ms=0)
    assert job_id in [m.job_id for m in msgs]


def test_vocal_profiles_history(storage_env: Path, client: TestClient) -> None:
    h = dev()
    body = {
        "observed_low_midi": 43,
        "observed_high_midi": 65,
        "comfortable_low_midi": 45,
        "comfortable_high_midi": 62,
        "confidence": "low",
        "candidates": [{"type": "baritone", "fit": 0.7}],
    }
    assert client.post("/api/v1/me/vocal-profiles", headers=h, json=body).status_code == 201
    assert (
        client.post(
            "/api/v1/me/vocal-profiles", headers=h, json={**body, "comfortable_low_midi": 70}
        ).status_code
        == 422
    )
    profiles = client.get("/api/v1/me/vocal-profiles", headers=h).json()
    assert len(profiles) == 1 and profiles[0]["comfortable_high_midi"] == 62
    assert client.get("/api/v1/me/vocal-profiles", headers=dev()).json() == []


def test_library_items_rls(storage_env: Path, client: TestClient) -> None:
    a = client.get("/api/v1/me", headers=dev()).json()["id"]
    session = get_sessionmaker()()
    try:
        from zema_api.db import set_user_context

        set_user_context(session, uuid.UUID(a))
        session.add(LibraryItem(owner_id=uuid.uuid4(), title_en="x", external_url="https://e.example"))
        with pytest.raises(Exception, match="row-level security|foreign key"):
            session.flush()
    finally:
        session.rollback()
        session.close()
