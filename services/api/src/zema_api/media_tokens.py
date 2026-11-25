"""Short-lived HMAC-signed media URLs (audio elements cannot send auth headers)."""

import base64
import hashlib
import hmac
import time
import uuid

from zema_api.config import Settings


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def sign(
    settings: Settings, asset_id: uuid.UUID, user_id: uuid.UUID, ttl_s: int | None = None
) -> tuple[str, int]:
    expires = int(time.time()) + (ttl_s or settings.media_url_ttl_s)
    body = f"{asset_id}.{user_id}.{expires}".encode()
    mac = hmac.new(settings.signing_key(), body, hashlib.sha256).digest()
    return f"{_b64(body)}.{_b64(mac)}", expires


def verify(settings: Settings, token: str, asset_id: uuid.UUID) -> uuid.UUID | None:
    """Returns the user id the token was issued to, or None if invalid/expired/for another asset."""
    try:
        body_b64, mac_b64 = token.split(".", 1)
        body = _unb64(body_b64)
        expected = hmac.new(settings.signing_key(), body, hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _unb64(mac_b64)):
            return None
        a, u, exp = body.decode().split(".")
        if uuid.UUID(a) != asset_id or int(exp) < time.time():
            return None
        return uuid.UUID(u)
    except (ValueError, UnicodeDecodeError):
        return None
