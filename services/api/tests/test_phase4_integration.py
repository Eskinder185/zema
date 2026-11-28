"""Phase 4 integration tests: role/workflow enforcement (API and database), sharing, studio, AI proxy safety."""

import json
import threading
import uuid
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from zema_api.config import get_settings
from zema_api.db import get_sessionmaker, set_user_context, system_session
from zema_api.models import AuditEvent, PracticeSession, User, UserRole

pytestmark = pytest.mark.integration


def dev() -> dict[str, str]:
    return {"X-Zema-Dev-User": f"p4-{uuid.uuid4().hex[:14]}", "X-Zema-Dev-Name": "Phase4"}


def make_user(client: TestClient, *roles: str) -> tuple[dict[str, str], uuid.UUID]:
    headers = dev()
    me = client.get("/api/v1/me", headers=headers)
    assert me.status_code == 200, me.text
    uid = uuid.UUID(me.json()["id"])
    with system_session() as db, db.begin():
        for r in roles:
            db.add(UserRole(user_id=uid, role=r))
    return headers, uid


def body(title: str = "Test pattern", kind: str = "rhythm-pattern", audio: bool = False) -> dict[str, Any]:
    return {
        "kind": kind,
        "slug": f"item-{uuid.uuid4().hex[:10]}",
        "title": {"en": title},
        "body": {"steps": "L . R ."},
        "rights": {
            "holder": "Test author",
            "license": "owned",
            "statement": "Original material by the author.",
        },
        "sources": [],
        "has_audio": audio,
    }


def review(
    client: TestClient, headers: dict[str, str], item: str, kind: str, decision: str = "approve"
) -> Any:
    return client.post(
        f"/api/v1/content/{item}/reviews", headers=headers, json={"review_type": kind, "decision": decision}
    )


def move(client: TestClient, headers: dict[str, str], item: str, to: str, **extra: Any) -> Any:
    return client.post(f"/api/v1/content/{item}/transition", headers=headers, json={"to": to, **extra})


@pytest.fixture
def team(db_env: str, client: TestClient) -> dict[str, tuple[dict[str, str], uuid.UUID]]:
    return {
        "learner": make_user(client),
        "author": make_user(client, "instructor"),
        "reviewer": make_user(client, "reviewer"),
        "reviewer2": make_user(client, "reviewer"),
        "editor": make_user(client, "content-editor"),
        "admin": make_user(client, "admin"),
    }


def to_approved(client: TestClient, team: dict[str, Any], audio: bool = False) -> str:
    author, reviewer = team["author"][0], team["reviewer"][0]
    created = client.post("/api/v1/content", headers=author, json=body(audio=audio))
    assert created.status_code == 201, created.text
    item = created.json()["id"]
    assert move(client, author, item, "needs-technical-review").status_code == 200
    assert review(client, reviewer, item, "technical").status_code == 201
    assert move(client, reviewer, item, "needs-content-review").status_code == 200
    assert review(client, reviewer, item, "content").status_code == 201
    assert review(client, reviewer, item, "rights").status_code == 201
    if audio:
        assert (
            move(client, reviewer, item, "approved").status_code == 409
        )  # audio-quality review still missing
        assert review(client, reviewer, item, "audio-quality").status_code == 201
    r = move(client, reviewer, item, "approved")
    assert r.status_code == 200, r.text
    return item


def test_learner_cannot_author_or_review(client: TestClient, team: dict[str, Any]) -> None:
    learner = team["learner"][0]
    assert client.post("/api/v1/content", headers=learner, json=body()).status_code == 403
    author = team["author"][0]
    item = client.post("/api/v1/content", headers=author, json=body()).json()["id"]
    assert client.get(f"/api/v1/content/{item}", headers=learner).status_code == 404  # drafts are private
    assert review(client, learner, item, "technical").status_code == 403
    assert client.get("/api/v1/content/published").json() == []


def test_full_workflow_and_publication_rules(client: TestClient, team: dict[str, Any]) -> None:
    author, reviewer, editor, learner = (
        team["author"][0],
        team["reviewer"][0],
        team["editor"][0],
        team["learner"][0],
    )
    item = to_approved(client, team)
    # Approval alone never publishes.
    assert client.get("/api/v1/content/published").json() == []
    assert move(client, author, item, "published").status_code == 403  # an instructor cannot publish
    assert (
        move(client, reviewer, item, "published").status_code == 403
    )  # reviewers review; they do not publish
    pub = move(client, editor, item, "published")
    assert pub.status_code == 200, pub.text
    assert pub.json()["published_version"] == 1
    listing = client.get("/api/v1/content/published").json()  # anonymous
    assert [i["id"] for i in listing] == [item]
    # A learner can read published content but cannot change it, and no phantom event is recorded.
    assert move(client, learner, item, "archived").status_code == 403
    assert client.get("/api/v1/content/published").json()[0]["state"] == "published"
    slug = pub.json()["slug"]
    assert client.get(f"/api/v1/content/published/{slug}", headers=learner).status_code == 200
    # Published content is read-only history: no new version while published.
    nv = {k: v for k, v in body().items() if k in ("title", "body", "rights", "sources", "has_audio")}
    assert client.post(f"/api/v1/content/{item}/versions", headers=author, json=nv).status_code == 409
    hist = client.get(f"/api/v1/content/{item}/history", headers=editor).json()
    assert [h["to"] for h in hist] == [
        "needs-technical-review",
        "needs-content-review",
        "approved",
        "published",
    ]
    # Archive hides it; restore creates a new draft version.
    assert move(client, editor, item, "archived").status_code == 200
    assert client.get("/api/v1/content/published").json() == []
    restored = move(client, editor, item, "draft")
    assert restored.status_code == 200 and restored.json()["current_version"] == 2


def test_review_evidence_is_required(client: TestClient, team: dict[str, Any]) -> None:
    author, reviewer = team["author"][0], team["reviewer"][0]
    item = client.post("/api/v1/content", headers=author, json=body()).json()["id"]
    move(client, author, item, "needs-technical-review")
    assert (
        move(client, reviewer, item, "needs-content-review").status_code == 409
    )  # no technical approval yet
    review(client, reviewer, item, "technical", "request-changes")
    assert (
        move(client, reviewer, item, "needs-content-review").status_code == 409
    )  # a request for changes is not approval
    # Direct jumps are illegal.
    assert move(client, author, item, "published").status_code in (403, 409)


def test_audio_content_needs_audio_quality_review(client: TestClient, team: dict[str, Any]) -> None:
    assert to_approved(client, team, audio=True)


def test_separation_of_duties(client: TestClient, db_env: str) -> None:
    both, _ = make_user(client, "instructor", "reviewer")
    item = client.post("/api/v1/content", headers=both, json=body()).json()["id"]
    move(client, both, item, "needs-technical-review")
    assert review(client, both, item, "technical").status_code == 403  # API
    # ... and the database refuses even if the API were bypassed.
    uid = client.get("/api/v1/me", headers=both).json()["id"]
    sm = get_sessionmaker()
    with sm() as s:
        set_user_context(s, uuid.UUID(uid))
        with pytest.raises(DBAPIError):
            s.execute(
                text(
                    "INSERT INTO content_reviews (item_id, version, review_type, reviewer_id, decision) "
                    "VALUES (:i, 1, 'technical', :u, 'approve')"
                ),
                {"i": item, "u": uid},
            )
        s.rollback()


def test_database_blocks_bypass_of_the_workflow(client: TestClient, team: dict[str, Any]) -> None:
    author_id = team["author"][1]
    item = client.post("/api/v1/content", headers=team["author"][0], json=body()).json()["id"]
    sm = get_sessionmaker()
    for sql in (
        "UPDATE content_items SET state = 'published', published_version = 1 WHERE id = :i",
        "UPDATE content_items SET state = 'approved' WHERE id = :i",
        "UPDATE content_items SET owner_id = gen_random_uuid() WHERE id = :i",
    ):
        with sm() as s:
            set_user_context(s, author_id)
            with pytest.raises(DBAPIError):
                s.execute(text(sql), {"i": item})
            s.rollback()
    with sm() as s:  # versions and reviews are immutable
        set_user_context(s, author_id)
        assert (
            s.execute(
                text("UPDATE content_versions SET body = '{}' WHERE item_id = :i"), {"i": item}
            ).rowcount
            == 0
        )
        assert s.execute(text("DELETE FROM content_versions WHERE item_id = :i"), {"i": item}).rowcount == 0
        s.rollback()
    with (
        system_session() as db
    ):  # even a trusted context cannot rewrite a version (no UPDATE policy + trigger)
        assert (
            db.execute(
                text("UPDATE content_versions SET body = '{}' WHERE item_id = :i"), {"i": item}
            ).rowcount
            == 0
        )
        body_now = db.execute(
            text("SELECT body FROM content_versions WHERE item_id = :i"), {"i": item}
        ).scalar()
        assert body_now == {"steps": "L . R ."}
        db.rollback()
    with sm() as s:  # unauthenticated context sees nothing and writes nothing
        s.info["zema_user_id"] = None
        assert s.execute(text("SELECT count(*) FROM content_items")).scalar() == 0
        s.rollback()


def test_scheduled_publication_is_not_visible_early(client: TestClient, team: dict[str, Any]) -> None:
    item = to_approved(client, team)
    later = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    r = move(client, team["editor"][0], item, "published", publish_at=later)
    assert r.status_code == 200
    assert client.get("/api/v1/content/published").json() == []  # scheduled for later
    with system_session() as db, db.begin():
        db.execute(
            text("UPDATE content_items SET publish_at = now() - interval '1 minute' WHERE id = :i"),
            {"i": item},
        )
    assert [i["id"] for i in client.get("/api/v1/content/published").json()] == [item]


def test_audit_trail_records_workflow_decisions(client: TestClient, team: dict[str, Any]) -> None:
    item = to_approved(client, team)
    move(client, team["editor"][0], item, "published")
    with system_session() as db:
        actions = [
            a.action
            for a in db.scalars(
                select(AuditEvent).where(AuditEvent.entity_id == item).order_by(AuditEvent.occurred_at)
            )
        ]
    assert {"content.create", "content.review", "content.approved", "content.published"} <= set(actions)


def test_admin_role_management(client: TestClient, team: dict[str, Any]) -> None:
    learner_id = team["learner"][1]
    payload = {"user_id": str(learner_id), "role": "reviewer", "action": "grant"}
    assert client.post("/api/v1/admin/roles", headers=team["author"][0], json=payload).status_code == 403
    ok = client.post("/api/v1/admin/roles", headers=team["admin"][0], json=payload)
    assert ok.status_code == 200 and "reviewer" in ok.json()["roles"]
    me = client.get("/api/v1/me", headers=team["learner"][0]).json()
    assert "reviewer" in me["roles"]
    own = {"user_id": str(team["admin"][1]), "role": "admin", "action": "revoke"}
    assert client.post("/api/v1/admin/roles", headers=team["admin"][0], json=own).status_code == 409


# ---- sharing -------------------------------------------------------------------------------------------------


def make_session(user_id: uuid.UUID) -> uuid.UUID:
    with system_session() as db, db.begin():
        s = PracticeSession(
            user_id=user_id,
            status="completed",
            started_at=datetime.now(UTC),
            ended_at=datetime.now(UTC),
            exercise_key="kebero-left-pulse",
        )
        db.add(s)
        db.flush()
        return s.id


def test_sharing_is_explicit_private_and_revocable(client: TestClient, db_env: str) -> None:
    learner, learner_id = make_user(client)
    teacher, teacher_id = make_user(client, "instructor")
    other, _ = make_user(client, "instructor")
    plain, plain_id = make_user(client)
    session_id = make_session(learner_id)
    # Before sharing nothing is visible to the instructor.
    assert client.get(f"/api/v1/shares/{uuid.uuid4()}", headers=teacher).status_code == 404
    # Cannot share with a non-instructor (generic error) or someone else's record.
    assert (
        client.post(
            "/api/v1/shares",
            headers=learner,
            json={
                "instructor": str(plain_id),
                "target_type": "practice_session",
                "target_id": str(session_id),
            },
        ).status_code
        == 404
    )
    assert client.post(
        "/api/v1/shares",
        headers=teacher,
        json={"instructor": str(teacher_id), "target_type": "practice_session", "target_id": str(session_id)},
    ).status_code in (404, 422)
    created = client.post(
        "/api/v1/shares",
        headers=learner,
        json={
            "instructor": str(teacher_id),
            "target_type": "practice_session",
            "target_id": str(session_id),
            "note": "Please listen to this",
        },
    )
    assert created.status_code == 201, created.text
    share_id = created.json()["id"]
    detail = client.get(f"/api/v1/shares/{share_id}", headers=teacher)
    assert detail.status_code == 200 and detail.json()["report"]["exercise_key"] == "kebero-left-pulse"
    assert client.get(f"/api/v1/shares/{share_id}", headers=other).status_code == 404  # another instructor
    assert client.get(f"/api/v1/shares/{share_id}", headers=plain).status_code == 404
    # The instructor sees only what was shared: not the learner's other sessions.
    other_session = make_session(learner_id)
    sm = get_sessionmaker()
    with sm() as s:
        set_user_context(s, teacher_id)
        ids = {str(r) for r in s.scalars(select(PracticeSession.id))}
    assert str(session_id) in ids and str(other_session) not in ids
    # Annotations (timestamped) and assignments.
    ann = client.post(
        f"/api/v1/shares/{share_id}/annotations",
        headers=teacher,
        json={"at_s": 12.5, "text": "Slow the second phrase", "lang": "en"},
    )
    assert ann.status_code == 201
    assert client.get(f"/api/v1/shares/{share_id}", headers=learner).json()["annotations"][0]["at_s"] == 12.5
    assign = client.post(
        "/api/v1/assignments",
        headers=teacher,
        json={"learner_id": str(learner_id), "lesson_key": "inst:kebero-alternate-slow"},
    )
    assert assign.status_code == 201
    assert (
        client.get("/api/v1/assignments", headers=learner).json()[0]["lesson_key"]
        == "inst:kebero-alternate-slow"
    )
    assert (
        client.post(
            "/api/v1/assignments", headers=other, json={"learner_id": str(learner_id), "lesson_key": "x:y"}
        ).status_code
        == 403
    )
    # Revocation is immediate for reads, annotations and new assignments.
    assert (
        client.delete(f"/api/v1/shares/{share_id}", headers=teacher).status_code == 404
    )  # only the learner can revoke
    assert client.delete(f"/api/v1/shares/{share_id}", headers=learner).json()["status"] == "revoked"
    assert client.get(f"/api/v1/shares/{share_id}", headers=teacher).status_code == 404
    assert (
        client.post(
            f"/api/v1/shares/{share_id}/annotations", headers=teacher, json={"text": "late"}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/assignments", headers=teacher, json={"learner_id": str(learner_id), "lesson_key": "x:y"}
        ).status_code
        == 403
    )
    with sm() as s:
        set_user_context(s, teacher_id)
        assert not list(s.scalars(select(PracticeSession.id)))


# ---- studio --------------------------------------------------------------------------------------------------


def lyrics_doc(text_: str = "ሰላም") -> dict[str, Any]:
    return {
        "schema": "zema.lyrics/1",
        "id": "d",
        "language": "am",
        "lines": [{"id": "l1", "start": 1, "end": None, "text": text_, "original": "ሰላም"}],
        "source": {"description": "entered by the user"},
        "review": {"status": "unreviewed", "history": []},
    }


def test_lyrics_collections_state_and_export_are_private(client: TestClient, db_env: str) -> None:
    a, _ = make_user(client)
    b, _ = make_user(client)
    doc_id = str(uuid.uuid4())
    put = client.put(
        f"/api/v1/studio/lyrics/{doc_id}", headers=a, json={"language": "am", "doc": lyrics_doc()}
    )
    assert put.status_code == 200 and put.json()["version"] == 1
    stale = client.put(
        f"/api/v1/studio/lyrics/{doc_id}",
        headers=a,
        json={"language": "am", "doc": lyrics_doc("ሰላምታ"), "expected_version": 5},
    )
    assert stale.status_code == 409
    ok = client.put(
        f"/api/v1/studio/lyrics/{doc_id}",
        headers=a,
        json={"language": "am", "doc": lyrics_doc("ሰላምታ"), "expected_version": 1},
    )
    assert ok.json()["version"] == 2 and ok.json()["doc"]["lines"][0]["original"] == "ሰላም"
    assert (
        client.put(
            f"/api/v1/studio/lyrics/{uuid.uuid4()}",
            headers=a,
            json={"language": "am", "doc": {"schema": "x", "lines": []}},
        ).status_code
        == 422
    )
    bad = lyrics_doc()
    del bad["lines"][0]["original"]
    assert (
        client.put(
            f"/api/v1/studio/lyrics/{uuid.uuid4()}", headers=a, json={"language": "am", "doc": bad}
        ).status_code
        == 422
    )
    assert client.get("/api/v1/studio/lyrics", headers=b).json() == []
    hijack = client.put(
        f"/api/v1/studio/lyrics/{doc_id}", headers=b, json={"language": "am", "doc": lyrics_doc("hijack")}
    )
    assert hijack.status_code == 409  # opaque: no hint that the id belongs to someone else
    assert client.get("/api/v1/studio/lyrics", headers=a).json()[0]["doc"]["lines"][0]["text"] == "ሰላምታ"

    cid = str(uuid.uuid4())
    assert (
        client.put(
            f"/api/v1/studio/collections/{cid}",
            headers=a,
            json={
                "name": "Lent",
                "kind": "playlist",
                "items": [{"type": "exercise", "id": "exercise:hum-tonic"}],
            },
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/studio/collections/{uuid.uuid4()}",
            headers=a,
            json={"name": "x", "items": [{"type": "evil", "id": "1"}]},
        ).status_code
        == 422
    )
    assert client.get("/api/v1/studio/collections", headers=b).json() == []

    assert (
        client.put(
            "/api/v1/studio/state", headers=a, json={"data": {"goals": [1]}, "base_version": 0}
        ).json()["version"]
        == 1
    )
    conflict = client.put("/api/v1/studio/state", headers=a, json={"data": {"goals": [2]}, "base_version": 0})
    assert conflict.status_code == 409 and conflict.json()["detail"]["server_version"] == 1
    assert client.get("/api/v1/studio/state", headers=b).json()["version"] == 0

    export = client.get("/api/v1/studio/export", headers=a).json()
    assert export["schema"] == "zema.export/1" and export["learner_state"] == {"goals": [1]}
    assert [c["name"] for c in export["collections"]] == ["Lent"]
    assert client.get("/api/v1/studio/export", headers=b).json()["collections"] == []


# ---- AI provider ---------------------------------------------------------------------------------------------


class FakeProvider(BaseHTTPRequestHandler):
    seen: list[dict[str, Any]] = []

    def log_message(self, *args: Any) -> None:  # silence
        return

    def _send(self, code: int, payload: Any, headers: dict[str, str] | None = None) -> None:
        data = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        FakeProvider.seen.append({"path": self.path, "auth": self.headers.get("Authorization")})
        if self.path.endswith("/redirect/models"):
            return self._send(302, {}, {"Location": "http://169.254.169.254/"})
        self._send(200, {"data": [{"id": "model-a"}, {"id": "model-b"}]})

    def do_POST(self) -> None:
        n = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(n) or b"{}")
        FakeProvider.seen.append(
            {"path": self.path, "auth": self.headers.get("Authorization"), "body": payload}
        )
        content = (
            "OK"
            if payload.get("max_tokens") == 8
            else "Try humming <b>slowly</b>. See https://evil.example/x and [here](http://evil.example)."
        )
        self._send(200, {"choices": [{"message": {"content": content}}]})


@pytest.fixture
def provider() -> Any:
    FakeProvider.seen = []
    server = HTTPServer(("127.0.0.1", 0), FakeProvider)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{server.server_port}/v1"
    server.shutdown()


def test_ai_endpoint_ssrf_guards(client: TestClient, db_env: str) -> None:
    h, _ = make_user(client)
    for url in (
        "http://169.254.169.254/latest/meta-data",
        "https://169.254.169.254/",
        "https://127.0.0.1:9/v1",
        "https://localhost/v1",
        "https://10.1.2.3/v1",
        "https://[::1]/v1",
        "https://user:pw@api.example.com/v1",
        "https://api.example.com/v1?x=1",
        "ftp://api.example.com/",
        "https://2130706433/",
        "http://api.example.com/v1",
        "https://service.internal/v1",
    ):
        r = client.put("/api/v1/ai/config", headers=h, json={"kind": "openai-compatible", "base_url": url})
        assert r.status_code == 422, (url, r.text)
    assert client.get("/api/v1/ai/config", headers=h).json() == {
        "configured": False,
        "kind": None,
        "base_url": None,
        "model": None,
        "has_key": False,
        "key_hint": None,
    }
    assert (
        client.post(
            "/api/v1/ai/complete", headers=h, json={"system": "s", "user": "u", "consent_confirmed": True}
        ).status_code
        == 409
    )


def test_dns_rebinding_to_private_address_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    import socket

    from zema_api.ai.client import EndpointRejected, parse_endpoint, resolve_public

    settings = get_settings()
    endpoint = parse_endpoint("https://rebind.example.com/v1", settings)
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))],
    )
    with pytest.raises(EndpointRejected):
        resolve_public(endpoint, settings)
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *a, **k: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443)),
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.1", 443)),
        ],
    )
    with pytest.raises(EndpointRejected):
        resolve_public(endpoint, settings)  # ANY private address among the answers is refused


def test_ai_provider_setup_flow_keeps_keys_secret(
    client: TestClient, db_env: str, provider: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ZEMA_AI_ALLOW_PRIVATE_ENDPOINTS", "true")  # tests talk to 127.0.0.1
    get_settings.cache_clear()
    h, uid = make_user(client)
    secret = "sk-test-SECRET-1234567890"
    r = client.put(
        "/api/v1/ai/config",
        headers=h,
        json={"kind": "openai-compatible", "base_url": provider, "api_key": secret},
    )
    assert r.status_code == 200, r.text
    assert secret not in r.text and r.json()["has_key"] is True and r.json()["key_hint"] == "7890"
    assert secret not in client.get("/api/v1/ai/config", headers=h).text
    models = client.get("/api/v1/ai/models", headers=h)
    assert models.json() == {"models": ["model-a", "model-b"]}
    assert FakeProvider.seen[-1]["auth"] == f"Bearer {secret}"
    # No model selected yet: test/complete need one.
    assert client.post("/api/v1/ai/test", headers=h).status_code == 409
    assert (
        client.put(
            "/api/v1/ai/config",
            headers=h,
            json={"kind": "openai-compatible", "base_url": provider, "model": "model-a"},
        ).json()["has_key"]
        is True
    )  # key kept
    test = client.post("/api/v1/ai/test", headers=h)
    assert test.status_code == 200 and test.json()["ok"] is True
    done = client.post(
        "/api/v1/ai/complete",
        headers=h,
        json={"system": "explain", "user": "findings", "consent_confirmed": True},
    )
    assert done.status_code == 200
    text_ = done.json()["text"]
    assert (
        "<b>" not in text_ and "evil.example" not in text_ and "slowly" in text_
    )  # untrusted output reduced to plain text
    assert (
        client.post(
            "/api/v1/ai/complete", headers=h, json={"system": "x", "user": "y", "consent_confirmed": False}
        ).status_code
        == 422
    )
    # The key is encrypted at rest.
    with system_session() as db:
        raw = db.execute(
            text("SELECT encrypted_key FROM ai_provider_configs WHERE user_id = :u"), {"u": uid}
        ).scalar()
    assert raw is not None and secret.encode() not in bytes(raw)
    # Another user cannot see or use it.
    other, _ = make_user(client)
    assert client.get("/api/v1/ai/config", headers=other).json()["configured"] is False
    assert (
        client.post(
            "/api/v1/ai/complete", headers=other, json={"system": "x", "user": "y", "consent_confirmed": True}
        ).status_code
        == 409
    )
    # Redirects are never followed.
    assert (
        client.put(
            "/api/v1/ai/config", headers=h, json={"kind": "custom", "base_url": provider + "/redirect"}
        ).status_code
        == 200
    )
    assert client.get("/api/v1/ai/models", headers=h).status_code == 502
    # Deleting removes everything.
    assert client.delete("/api/v1/ai/config", headers=h).status_code == 204
    assert client.get("/api/v1/ai/config", headers=h).json()["configured"] is False
    _ = User
