"""Durable job queue on Redis Streams.

* PostgreSQL ``processing_jobs`` is the source of truth for job state.
* The Redis stream carries job ids; a consumer group gives at-least-once
  delivery. Messages are acknowledged only after the job's terminal state is
  committed. Messages left pending by a crashed worker are reclaimed with
  XAUTOCLAIM after the visibility timeout.
* Handlers must therefore be idempotent; the worker skips jobs already in a
  terminal state.
"""

import uuid
from dataclasses import dataclass
from typing import Any, cast

from redis import Redis
from redis.exceptions import ResponseError


@dataclass(frozen=True)
class QueueMessage:
    message_id: str
    job_id: uuid.UUID
    reclaimed: bool = False


class JobQueue:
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
        message_id = self.redis.xadd(self.stream, {"job_id": str(job_id)})
        return _decode(message_id)

    def read(self, consumer: str, count: int = 1, block_ms: int = 5000) -> list[QueueMessage]:
        """Reclaim stale pending messages first, then read new ones."""
        reclaimed = self._reclaim(consumer, count)
        if reclaimed:
            return reclaimed
        response = cast(
            list[Any],
            self.redis.xreadgroup(self.group, consumer, {self.stream: ">"}, count=count, block=block_ms),
        )
        messages: list[QueueMessage] = []
        for _stream, entries in response or []:
            for message_id, fields in entries:
                messages.append(self._to_message(message_id, fields, reclaimed=False))
        return messages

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

    @staticmethod
    def _to_message(message_id: Any, fields: dict[Any, Any], reclaimed: bool) -> QueueMessage:
        raw = fields.get(b"job_id", fields.get("job_id"))
        return QueueMessage(_decode(message_id), uuid.UUID(_decode(raw)), reclaimed)


def _decode(value: Any) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


def queue_from_settings() -> JobQueue | None:
    from zema_api.config import get_settings

    settings = get_settings()
    if not settings.redis_url:
        return None
    redis = Redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=10)
    return JobQueue(redis, settings.job_stream, settings.job_group, settings.job_visibility_timeout_s)
