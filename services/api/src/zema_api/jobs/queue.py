"""Durable job queues.

PostgreSQL ``processing_jobs`` is always the source of truth. Two transports
deliver job ids to workers:

* ``RedisJobQueue`` — Redis Streams consumer group; at-least-once delivery,
  stalled messages reclaimed with XAUTOCLAIM after the visibility timeout.
* ``PostgresJobQueue`` — polls queued rows (``FOR UPDATE SKIP LOCKED``); needs
  no extra service and is the local/test default.

Workers claim a job with a conditional UPDATE (queued → running), so duplicate
delivery or concurrent workers can never run the same job twice at once.
"""

import time
import uuid
from dataclasses import dataclass
from typing import Any, Protocol, cast

from redis import Redis
from redis.exceptions import ResponseError
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker


@dataclass(frozen=True)
class QueueMessage:
    message_id: str
    job_id: uuid.UUID
    reclaimed: bool = False


class JobQueue(Protocol):
    visibility_timeout_ms: int

    def ensure_group(self) -> None: ...
    def enqueue(self, job_id: uuid.UUID) -> str: ...
    def read(self, consumer: str, count: int = 1, block_ms: int = 5000) -> list[QueueMessage]: ...
    def ack(self, message_id: str) -> None: ...
    def depth(self) -> int: ...


class RedisJobQueue:
    def __init__(self, redis: Redis, stream: str, group: str, visibility_timeout_s: int = 300) -> None:
        self.redis = redis
        self.stream = stream
        self.group = group
        self.visibility_timeout_ms = visibility_timeout_s * 1000

    def ensure_group(self) -> None:
        try:
            self.redis.xgroup_create(self.stream, self.group, id="0", mkstream=True)
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

    def enqueue(self, job_id: uuid.UUID) -> str:
        return _decode(self.redis.xadd(self.stream, {"job_id": str(job_id)}))

    def read(self, consumer: str, count: int = 1, block_ms: int = 5000) -> list[QueueMessage]:
        reclaimed = self._reclaim(consumer, count)
        if reclaimed:
            return reclaimed
        response = cast(
            list[Any],
            self.redis.xreadgroup(self.group, consumer, {self.stream: ">"}, count=count, block=block_ms),
        )
        return [
            self._to_message(message_id, fields, reclaimed=False)
            for _stream, entries in response or []
            for message_id, fields in entries
        ]

    def _reclaim(self, consumer: str, count: int) -> list[QueueMessage]:
        result: list[Any] = self.redis.xautoclaim(
            self.stream,
            self.group,
            consumer,
            min_idle_time=self.visibility_timeout_ms,
            start_id="0-0",
            count=count,
        )
        entries = result[1] if len(result) > 1 else []
        return [self._to_message(mid, fields, reclaimed=True) for mid, fields in entries if fields]

    def ack(self, message_id: str) -> None:
        pipe = self.redis.pipeline()
        pipe.xack(self.stream, self.group, message_id)
        pipe.xdel(self.stream, message_id)
        pipe.execute()

    def pending_count(self) -> int:
        info: dict[str, Any] = self.redis.xpending(self.stream, self.group)
        return int(info.get("pending", 0))

    def depth(self) -> int:
        return int(self.redis.xlen(self.stream))

    @staticmethod
    def _to_message(message_id: Any, fields: dict[Any, Any], reclaimed: bool) -> QueueMessage:
        raw = fields.get(b"job_id", fields.get("job_id"))
        return QueueMessage(_decode(message_id), uuid.UUID(_decode(raw)), reclaimed)


class PostgresJobQueue:
    """Polling transport over ``processing_jobs`` (no broker)."""

    def __init__(
        self, session_factory: sessionmaker[Session], visibility_timeout_s: int = 300, poll_s: float = 0.5
    ):
        self.session_factory = session_factory
        self.visibility_timeout_ms = visibility_timeout_s * 1000
        self.poll_s = poll_s

    def ensure_group(self) -> None:
        return None

    def enqueue(self, job_id: uuid.UUID) -> str:
        return str(job_id)  # the committed 'queued' row is the message

    def read(self, consumer: str, count: int = 1, block_ms: int = 5000) -> list[QueueMessage]:
        deadline = time.monotonic() + block_ms / 1000
        while True:
            with self.session_factory() as db:
                db.info["zema_system"] = True
                rows = db.execute(
                    text(
                        "SELECT id FROM processing_jobs WHERE status = 'queued' "
                        "AND (next_attempt_at IS NULL OR next_attempt_at <= now()) "
                        "ORDER BY queued_at LIMIT :n FOR UPDATE SKIP LOCKED"
                    ),
                    {"n": count},
                ).all()
                db.rollback()
            if rows:
                return [QueueMessage(str(r[0]), r[0]) for r in rows]
            if time.monotonic() >= deadline:
                return []
            time.sleep(self.poll_s)

    def ack(self, message_id: str) -> None:
        return None

    def depth(self) -> int:
        with self.session_factory() as db:
            db.info["zema_system"] = True
            return int(
                db.execute(text("SELECT count(*) FROM processing_jobs WHERE status = 'queued'")).scalar() or 0
            )


def _decode(value: Any) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


def queue_from_settings() -> JobQueue | None:
    from zema_api.config import get_settings
    from zema_api.db import get_sessionmaker

    settings = get_settings()
    if settings.queue_backend == "postgres":
        return PostgresJobQueue(get_sessionmaker(), settings.job_visibility_timeout_s)
    if not settings.redis_url:
        return None
    redis = Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=10)
    return RedisJobQueue(redis, settings.job_stream, settings.job_group, settings.job_visibility_timeout_s)
