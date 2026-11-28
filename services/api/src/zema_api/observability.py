"""Structured logging, request correlation ids and in-process operational metrics.

Privacy: log lines hold the route TEMPLATE (never the concrete path with ids), method, status, duration and
the correlation id. They never hold query strings, headers, bodies, audio, lyrics, tokens or user ids.
"""

import json
import logging
import re
import threading
import time
import uuid
from collections import defaultdict
from contextvars import ContextVar
from typing import Any

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
BUCKETS_MS = (10, 25, 50, 100, 250, 500, 1000, 2500, 5000)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out: dict[str, Any] = {
            "ts": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(record.created))
            + f".{int(record.msecs):03d}Z",
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "request_id": request_id_var.get(),
        }
        extra = getattr(record, "fields", None)
        if isinstance(extra, dict):
            out.update(extra)
        if record.exc_info and record.exc_info[0] is not None:
            out["exc_type"] = record.exc_info[0].__name__  # never the message: it may contain user data
        return json.dumps(out, ensure_ascii=False, separators=(",", ":"))


def configure_logging(fmt: str = "json", level: str = "INFO") -> None:
    root = logging.getLogger()
    root.setLevel(level.upper())
    handler = logging.StreamHandler()
    handler.setFormatter(
        JsonFormatter()
        if fmt == "json"
        else logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
    )
    root.handlers[:] = [handler]
    # Uvicorn's access log prints paths and query strings; the middleware logs a sanitised line instead.
    logging.getLogger("uvicorn.access").disabled = True


def new_request_id(incoming: str | None) -> str:
    return incoming if incoming and _REQUEST_ID_RE.match(incoming) else uuid.uuid4().hex


class Metrics:
    """Small thread-safe counters/histograms. Process-local: each replica reports its own."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started = time.time()
        self.requests: dict[tuple[str, str, int], int] = defaultdict(int)
        self.latency: dict[str, list[int]] = defaultdict(lambda: [0] * (len(BUCKETS_MS) + 1))
        self.latency_sum_ms: dict[str, float] = defaultdict(float)
        self.auth_failures = 0
        self.rate_limited = 0
        self.unhandled_errors = 0

    def observe(self, method: str, route: str, status: int, ms: float) -> None:
        with self._lock:
            self.requests[(method, route, status)] += 1
            key = f"{method} {route}"
            idx = next((i for i, b in enumerate(BUCKETS_MS) if ms <= b), len(BUCKETS_MS))
            self.latency[key][idx] += 1
            self.latency_sum_ms[key] += ms
            if status in (401, 403):
                self.auth_failures += 1
            if status == 429:
                self.rate_limited += 1
            if status >= 500:
                self.unhandled_errors += 1

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            total = sum(self.requests.values())
            errors = sum(n for (_, _, s), n in self.requests.items() if s >= 500)
            hist = [0] * (len(BUCKETS_MS) + 1)
            for h in self.latency.values():
                for i, n in enumerate(h):
                    hist[i] += n
            ranked = sorted(self.latency.items(), key=lambda kv: -sum(kv[1]))[:15]
            routes = [
                {"route": k, "count": sum(v), "mean_ms": round(self.latency_sum_ms[k] / max(1, sum(v)), 1)}
                for k, v in ranked
            ]
            return {
                "uptime_s": int(time.time() - self.started),
                "requests": total,
                "server_errors": errors,
                "error_rate": round(errors / total, 4) if total else 0.0,
                "auth_failures": self.auth_failures,
                "rate_limited": self.rate_limited,
                "latency_buckets_ms": dict(zip([*map(str, BUCKETS_MS), "inf"], hist, strict=True)),
                "latency_p95_ms": _percentile(hist, 0.95),
                "top_routes": routes,
            }


def _percentile(hist: list[int], q: float) -> int | None:
    total = sum(hist)
    if not total:
        return None
    target, seen = total * q, 0
    for i, n in enumerate(hist):
        seen += n
        if seen >= target:
            return BUCKETS_MS[i] if i < len(BUCKETS_MS) else BUCKETS_MS[-1] * 2
    return None


metrics = Metrics()
