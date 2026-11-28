"""Phase 4 unit tests that need no services."""

import pytest
from pydantic import ValidationError

from zema_api.ai.client import EndpointRejected, parse_endpoint, sanitize_text
from zema_api.config import Settings
from zema_api.models.base import PUBLICATION_STATUSES
from zema_api.roles import has_role


def settings(**kw: object) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "url",
    [
        "http://169.254.169.254/",
        "https://127.0.0.1/v1",
        "https://localhost/v1",
        "https://10.0.0.1/v1",
        "https://192.168.0.5/v1",
        "https://[::1]/v1",
        "https://[::ffff:127.0.0.1]/v1",
        "https://u:p@api.example.com/",
        "https://api.example.com/?q=1",
        "https://api.example.com/#x",
        "http://api.example.com/v1",
        "https://2130706433/",
        "https://0x7f000001/",
        "https://x.internal/",
        "https://x.local/",
        "file:///etc/passwd",
        "gopher://api.example.com/",
        "not a url",
    ],
)
def test_public_provider_endpoints_are_validated(url: str) -> None:
    with pytest.raises(EndpointRejected):
        parse_endpoint(url, settings())


def test_valid_public_endpoint_and_private_opt_in() -> None:
    ep = parse_endpoint("https://api.example.com/v1/", settings())
    assert (ep.scheme, ep.host, ep.port, ep.base_path) == ("https", "api.example.com", 443, "/v1")
    local = parse_endpoint("http://127.0.0.1:11434/v1", settings(ai_allow_private_endpoints=True))
    assert local.port == 11434


def test_private_endpoints_can_never_be_enabled_outside_development() -> None:
    with pytest.raises(ValidationError):
        settings(
            env="production",
            ai_allow_private_endpoints=True,
            ai_secret_key="x" * 32,
            media_signing_key="y" * 32,
            database_url="postgresql+psycopg://u:p@db/zema",
        )
    with pytest.raises(ValidationError):
        settings(env="staging", media_signing_key="y" * 32)  # ai_secret_key required


def test_model_output_is_reduced_to_plain_text() -> None:
    out = sanitize_text("Hi <script>alert(1)</script> [x](http://e.com) https://evil.com ok‮")
    assert "<" not in out and "evil" not in out and "e.com" not in out and "‮" not in out
    assert sanitize_text("a" * 5000, 100).endswith("…")


def test_roles_and_states() -> None:
    assert has_role({"learner", "admin"}, "reviewer") and not has_role({"learner"}, "reviewer")
    assert {"needs-technical-review", "needs-content-review", "rejected", "processing"} <= set(
        PUBLICATION_STATUSES
    )


def test_sliding_window_limits_and_recovers() -> None:
    from zema_api.ratelimit import Rule, SlidingWindow, principal_key, rule_for

    w = SlidingWindow()
    rule = Rule("t", 3, 10)
    assert [w.hit("k", rule, now=t)[0] for t in (0, 1, 2, 3)] == [True, True, True, False]
    allowed, retry = w.hit("k", rule, now=4)
    assert not allowed and 5 <= retry <= 7
    assert w.hit("k", rule, now=11)[0] is True  # the first hit left the window
    assert w.hit("other", rule, now=4)[0] is True
    assert rule_for("POST", "/api/v1/library/uploads").name == "upload"
    assert rule_for("GET", "/api/v1/me").name == "default"
    assert principal_key("Bearer a", None, "1.1.1.1") != principal_key("Bearer b", None, "1.1.1.1")
    assert "1.1.1.1" not in principal_key(None, None, "1.1.1.1")  # keys are hashes, never raw identifiers


def test_metrics_report_error_rate_and_percentiles() -> None:
    from zema_api.observability import Metrics

    m = Metrics()
    for _ in range(90):
        m.observe("GET", "/a", 200, 20)
    for _ in range(10):
        m.observe("GET", "/a", 500, 3000)
    snap = m.snapshot()
    assert snap["requests"] == 100 and snap["error_rate"] == 0.1
    assert snap["latency_p95_ms"] >= 2500
    m.observe("GET", "/b", 401, 5)
    m.observe("GET", "/b", 429, 5)
    assert m.snapshot()["auth_failures"] == 1 and m.snapshot()["rate_limited"] == 1
