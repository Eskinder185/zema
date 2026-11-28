"""One ASGI middleware for the cross-cutting production concerns, in a fixed order: request id → body-size
limit → failed-auth lockout → cost-based rate limit → application → security headers → metrics and a sanitised
access log. Unhandled errors become a generic 500 with the correlation id (no details leak).
"""

import json
import logging
import time
from typing import Any

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from zema_api.config import NON_PRODUCTION, Settings
from zema_api.observability import metrics, new_request_id, request_id_var
from zema_api.ratelimit import AUTH_FAIL, SlidingWindow, principal_key, rule_for

logger = logging.getLogger("zema.api.access")
DOC_PATHS = ("/api/docs", "/api/openapi.json")
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "microphone=(), camera=(), geolocation=(), payment=()",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}


async def _json(send: Send, status: int, body: dict[str, Any], headers: dict[str, str] | None = None) -> None:
    raw = json.dumps(body).encode()
    hdrs = [(b"content-type", b"application/json"), (b"content-length", str(len(raw)).encode())]
    hdrs += [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    await send({"type": "http.response.start", "status": status, "headers": hdrs})
    await send({"type": "http.response.body", "body": raw})


class HardeningMiddleware:
    def __init__(self, app: ASGIApp, settings: Settings, limiter: SlidingWindow | None = None) -> None:
        self.app = app
        self.settings = settings
        self.limiter = limiter or SlidingWindow()
        self.hsts = settings.env not in NON_PRODUCTION

    def _client(self, scope: Scope, headers: dict[str, str]) -> str:
        if self.settings.trusted_proxy and headers.get("x-forwarded-for"):
            return headers["x-forwarded-for"].split(",")[0].strip()
        client = scope.get("client")
        return client[0] if client else "unknown"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
        rid = new_request_id(headers.get("x-request-id"))
        token = request_id_var.set(rid)
        method, path = scope["method"], scope["path"]
        started = time.perf_counter()
        status_seen = 500
        key = principal_key(
            headers.get("authorization"), headers.get("x-zema-dev-user"), self._client(scope, headers)
        )

        async def send_wrapper(message: Message) -> None:
            nonlocal status_seen
            if message["type"] == "http.response.start":
                status_seen = message["status"]
                out = MutableHeaders(scope=message)
                out["X-Request-ID"] = rid
                if not path.startswith(DOC_PATHS):
                    for k, v in SECURITY_HEADERS.items():
                        if k not in out:
                            out[k] = v
                if self.hsts:
                    out.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
            await send(message)

        try:
            early = await self._precheck(method, path, headers, key, send_wrapper)
            if not early:
                await self.app(scope, receive, send_wrapper)
                if status_seen == 401 and self.settings.rate_limit_enabled:
                    self.limiter.add(f"authfail:{key}", AUTH_FAIL)
        except Exception as exc:  # last line of defence; details stay in the server log
            logger.error("unhandled error", extra={"fields": {"exc_type": type(exc).__name__}})
            if status_seen == 500:
                await _json(send_wrapper, 500, {"detail": "Internal server error", "request_id": rid})
        finally:
            ms = (time.perf_counter() - started) * 1000
            route = getattr(scope.get("route"), "path", None) or (
                "unmatched" if status_seen == 404 else path.split("?")[0][:40]
            )
            metrics.observe(method, route, status_seen, ms)
            if not path.startswith("/api/health"):
                logger.info(
                    "request",
                    extra={
                        "fields": {
                            "method": method,
                            "route": route,
                            "status": status_seen,
                            "duration_ms": round(ms, 1),
                        }
                    },
                )
            request_id_var.reset(token)

    async def _precheck(self, method: str, path: str, headers: dict[str, str], key: str, send: Send) -> bool:
        if method in ("POST", "PUT", "PATCH") and "multipart/form-data" not in headers.get(
            "content-type", ""
        ):
            try:
                length = int(headers.get("content-length", "0"))
            except ValueError:
                length = 0
            if length > self.settings.max_json_body_kb * 1024:
                await _json(send, 413, {"detail": "Request body too large"})
                return True
        if (
            not self.settings.rate_limit_enabled
            or method == "OPTIONS"
            or not path.startswith("/api/")
            or path.startswith("/api/health")
        ):
            return False
        if self.limiter.count(f"authfail:{key}", AUTH_FAIL.window_s) >= AUTH_FAIL.limit:
            await _json(
                send,
                429,
                {"detail": "Too many failed authentication attempts; try again later"},
                {"Retry-After": "300"},
            )
            return True
        rule = rule_for(method, path)
        allowed, retry = self.limiter.hit(f"{rule.name}:{key}", rule)
        if not allowed:
            await _json(
                send, 429, {"detail": "Too many requests", "limit": rule.name}, {"Retry-After": str(retry)}
            )
            return True
        return False
