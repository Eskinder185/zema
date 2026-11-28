"""Cost-based request limits and failed-authentication lockout (in-process sliding windows).

Expensive operations get small budgets; ordinary reads get generous ones. Keys are a hash of the credential
header (or the client address when anonymous), so no identity is stored. Limits are per API process: run one
API replica, or add an edge limiter, when scaling out (see docs/SECURITY_ARCHITECTURE.md).
"""

import hashlib
import re
import time
from collections import OrderedDict, deque
from dataclasses import dataclass


@dataclass(frozen=True)
class Rule:
    name: str
    limit: int
    window_s: int


RULES: list[tuple[str, re.Pattern[str], Rule]] = [
    ("POST", re.compile(r"^/api/v1/library/uploads$"), Rule("upload", 30, 3600)),
    ("POST", re.compile(r"^/api/v1/library/items/[^/]+/reanalyze$"), Rule("reanalyze", 30, 3600)),
    ("POST", re.compile(r"^/api/v1/jobs$"), Rule("jobs", 60, 3600)),
    ("*", re.compile(r"^/api/v1/ai/(complete|test|models)$"), Rule("ai", 60, 3600)),
    ("PUT", re.compile(r"^/api/v1/ai/config$"), Rule("ai-config", 30, 3600)),
    ("GET", re.compile(r"^/api/v1/studio/export$"), Rule("export", 10, 3600)),
    ("POST", re.compile(r"^/api/v1/(shares|assignments)(/.*)?$"), Rule("share-write", 240, 3600)),
    ("POST", re.compile(r"^/api/v1/content(/.*)?$"), Rule("content-write", 240, 3600)),
    ("DELETE", re.compile(r"^/api/v1/me$"), Rule("account-delete", 5, 3600)),
]
DEFAULT = Rule("default", 900, 60)
AUTH_FAIL = Rule("auth-failures", 20, 300)
MAX_KEYS = 20_000


class SlidingWindow:
    def __init__(self) -> None:
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()

    def _prune(self, key: str, window_s: int, now: float) -> deque[float]:
        q = self._hits.setdefault(key, deque())
        self._hits.move_to_end(key)
        while q and q[0] <= now - window_s:
            q.popleft()
        while len(self._hits) > MAX_KEYS:
            self._hits.popitem(last=False)
        return q

    def count(self, key: str, window_s: int, now: float | None = None) -> int:
        return len(self._prune(key, window_s, time.monotonic() if now is None else now))

    def hit(self, key: str, rule: Rule, now: float | None = None) -> tuple[bool, int]:
        """Records a hit. Returns (allowed, retry_after_seconds)."""
        now = time.monotonic() if now is None else now
        q = self._prune(key, rule.window_s, now)
        if len(q) >= rule.limit:
            return False, max(1, int(q[0] + rule.window_s - now))
        q.append(now)
        return True, 0

    def add(self, key: str, rule: Rule, now: float | None = None) -> None:
        now = time.monotonic() if now is None else now
        self._prune(key, rule.window_s, now).append(now)

    def clear(self) -> None:
        self._hits.clear()


def rule_for(method: str, path: str) -> Rule:
    for m, pattern, rule in RULES:
        if (m == "*" or m == method) and pattern.match(path):
            return rule
    return DEFAULT


def principal_key(authorization: str | None, dev_user: str | None, client: str) -> str:
    material = authorization or (f"dev:{dev_user}" if dev_user else f"ip:{client}")
    return hashlib.sha256(material.encode()).hexdigest()[:24]
