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
