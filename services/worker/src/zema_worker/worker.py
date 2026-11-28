"""Worker loop: atomic claim, isolated execution with timeout, retries with
exponential backoff, dead-lettering, cancellation and stale-job recovery."""

import json
import logging
import multiprocessing
import signal
import socket
import time
import uuid
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from concurrent.futures.process import BrokenProcessPool
from datetime import UTC, datetime, timedelta
from types import FrameType
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from zema_api.config import Settings, get_settings
from zema_api.jobs.context import JobCancelled, PermanentJobError
from zema_api.jobs.queue import JobQueue, QueueMessage
from zema_worker.handlers import run_failure_hook, run_job, run_job_isolated

logger = logging.getLogger("zema.worker")
TERMINAL = {"succeeded", "failed", "cancelled"}
PERMANENT = (PermanentJobError, LookupError, ValueError)


def backoff_seconds(attempts: int) -> int:
    return int(min(300, 5 * 2 ** max(0, attempts - 1)))


class Worker:
    def __init__(
        self,
        queue: JobQueue,
        session_factory: sessionmaker[Session],
        consumer: str | None = None,
        settings: Settings | None = None,
        isolate: bool | None = None,
    ) -> None:
        self.queue = queue
        self.session_factory = session_factory
        self.settings = settings or get_settings()
        self.consumer = consumer or f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"
        self.isolate = self.settings.job_isolation if isolate is None else isolate
        self._pool: ProcessPoolExecutor | None = None
        self._stop = False

    # ------------------------------------------------------------ helpers
    def _session(self) -> Session:
        s = self.session_factory()
        s.info["zema_system"] = True  # trusted system context (bypasses user RLS)
        return s

    def _exec(self, sql: str, **params: Any) -> Any:
        with self._session() as db, db.begin():
            return db.execute(text(sql), params)

    def _pool_get(self) -> ProcessPoolExecutor:
        if self._pool is None:
            self._pool = ProcessPoolExecutor(
                max_workers=max(1, self.settings.worker_concurrency),
                mp_context=multiprocessing.get_context("spawn"),
            )
        return self._pool

    def _pool_reset(self) -> None:
        if self._pool is not None:
            for p in list(getattr(self._pool, "_processes", {}).values()):
                p.kill()
            self._pool.shutdown(wait=False, cancel_futures=True)
            self._pool = None

    def close(self) -> None:
        if self._pool is not None:
            self._pool.shutdown(wait=True, cancel_futures=True)
            self._pool = None

    def request_stop(self, _signum: int | None = None, _frame: FrameType | None = None) -> None:
        logger.info("stop requested")
        self._stop = True

    # ------------------------------------------------------------ recovery
    def reconcile(self) -> int:
        """Requeue jobs stuck 'running' past the visibility timeout; re-deliver due queued jobs."""
        cutoff = datetime.now(UTC) - timedelta(milliseconds=self.queue.visibility_timeout_ms)
        with self._session() as db, db.begin():
            stale = db.execute(
                text(
                    "UPDATE processing_jobs SET status = 'queued', stage = 'requeued (stale)', updated_at = now() "
                    "WHERE status = 'running' AND started_at < :cutoff RETURNING id"
                ),
                {"cutoff": cutoff},
            ).all()
            due = db.execute(
                text(
                    "SELECT id FROM processing_jobs WHERE status = 'queued' AND updated_at < now() - interval '30 seconds' "
                    "AND (next_attempt_at IS NULL OR next_attempt_at <= now())"
                )
            ).all()
        ids = {r[0] for r in stale} | {r[0] for r in due}
        for job_id in ids:
            self.queue.enqueue(job_id)
        if stale:
            logger.warning("requeued %d stale job(s)", len(stale))
        return len(ids)

    # ------------------------------------------------------------ processing
    def _claim(self, message: QueueMessage) -> dict[str, Any] | str | None:
        row = (
            self._exec(
                "UPDATE processing_jobs SET status = 'running', attempts = attempts + 1, started_at = now(), "
                "progress = 0, stage = 'starting', updated_at = now() "
                "WHERE id = :id AND status = 'queued' AND NOT cancel_requested "
                "AND (next_attempt_at IS NULL OR next_attempt_at <= now()) "
                "RETURNING type, payload, attempts, max_attempts, owner_id",
                id=message.job_id,
            )
            .mappings()
            .first()
        )
        if row:
            return dict(row)
        current = (
            self._exec(
                "SELECT status, cancel_requested FROM processing_jobs WHERE id = :id", id=message.job_id
            )
            .mappings()
            .first()
        )
        if current is None:
            return "missing"
        if current["status"] == "queued" and current["cancel_requested"]:
            self._exec(
                "UPDATE processing_jobs SET status = 'cancelled', finished_at = now(), stage = 'cancelled' WHERE id = :id",
                id=message.job_id,
            )
            return "cancelled"
        return str(current["status"])  # terminal, running elsewhere, or deferred retry

    def process(self, message: QueueMessage) -> str:
        claimed = self._claim(message)
        if not isinstance(claimed, dict):
            self.queue.ack(message.message_id)
            return claimed or "missing"
        job_type = str(claimed["type"])
        payload = dict(claimed["payload"] or {})
        attempts, max_attempts = int(claimed["attempts"]), int(claimed["max_attempts"])
        try:
            if self.isolate:
                future = self._pool_get().submit(run_job_isolated, str(message.job_id), job_type, payload)
                result = future.result(timeout=self.settings.job_timeout_s)
            else:
                result = run_job(message.job_id, job_type, payload, self.session_factory, self.settings)
            self._exec(
                "UPDATE processing_jobs SET status = 'succeeded', result = CAST(:r AS jsonb), error = NULL, "
                "progress = 100, stage = 'done', finished_at = now(), updated_at = now() WHERE id = :id",
                r=_json(result),
                id=message.job_id,
            )
            status = "succeeded"
        except JobCancelled:
            self._exec(
                "UPDATE processing_jobs SET status = 'cancelled', stage = 'cancelled', finished_at = now() WHERE id = :id",
                id=message.job_id,
            )
            run_failure_hook(job_type, payload, "cancelled", self.session_factory)
            status = "cancelled"
        except (FutureTimeout, BrokenProcessPool, Exception) as exc:
            if isinstance(exc, (FutureTimeout, BrokenProcessPool)):
                self._pool_reset()  # kill the stuck/crashed child
            error = "timeout" if isinstance(exc, FutureTimeout) else f"{type(exc).__name__}: {exc}"
            permanent = isinstance(exc, PERMANENT) or _remote_permanent(exc)
            retry = not permanent and attempts < max_attempts
            if retry:
                self._exec(
                    "UPDATE processing_jobs SET status = 'queued', error = :e, stage = 'retry scheduled', "
                    "next_attempt_at = now() + make_interval(secs => :b), updated_at = now() WHERE id = :id",
                    e=error[:2000],
                    b=backoff_seconds(attempts),
                    id=message.job_id,
                )
                status = "queued"
            else:
                self._exec(
                    "UPDATE processing_jobs SET status = 'failed', error = :e, stage = 'failed', finished_at = now(), "
                    "dead_lettered_at = CASE WHEN :dl THEN now() ELSE NULL END, updated_at = now() WHERE id = :id",
                    e=error[:2000],
                    dl=not permanent,
                    id=message.job_id,
                )
                run_failure_hook(job_type, payload, error, self.session_factory)
                status = "failed"
            logger.warning(
                "job %s %s (attempt %d/%d): %s", message.job_id, status, attempts, max_attempts, error
            )
        self.queue.ack(message.message_id)
        return status

    def heartbeat(self) -> None:
        """Tells operators this worker is alive (read by the admin operations status)."""
        info = json.dumps(
            {
                "device": self.settings.worker_device,
                "isolation": self.isolate,
                "concurrency": self.settings.worker_concurrency,
            }
        )
        self._exec(
            "INSERT INTO worker_heartbeats (worker_id, seen_at, info) VALUES (:w, now(), CAST(:i AS jsonb)) "
            "ON CONFLICT (worker_id) DO UPDATE SET seen_at = now(), info = EXCLUDED.info",
            w=self.consumer,
            i=info,
        )

    def purge_retention(self) -> None:
        """Deletes imports older than each owner's chosen retention period (hourly)."""
        from zema_api.privacy import purge_expired_recordings
        from zema_api.storage import storage_from_settings

        with self._session() as db, db.begin():
            removed = purge_expired_recordings(db, storage_from_settings(self.settings))
        if removed:
            logger.info("retention purge removed %d recordings", removed)

    def run(self, block_ms: int = 2000, reconcile_every: int = 30) -> None:
        self.queue.ensure_group()
        self.reconcile()
        signal.signal(signal.SIGINT, self.request_stop)
        signal.signal(signal.SIGTERM, self.request_stop)
        logger.info(
            "worker %s ready (isolation=%s, device=%s)",
            self.consumer,
            self.isolate,
            self.settings.worker_device,
        )
        loops = 0
        last_beat = last_purge = 0.0
        try:
            while not self._stop:
                now = time.monotonic()
                if now - last_beat > 15:
                    last_beat = now
                    try:
                        self.heartbeat()
                    except Exception:
                        logger.warning("heartbeat failed", exc_info=False)
                if now - last_purge > 3600:
                    last_purge = now
                    try:
                        self.purge_retention()
                    except Exception:
                        logger.warning("retention purge failed", exc_info=False)
                for message in self.queue.read(self.consumer, count=1, block_ms=block_ms):
                    status = self.process(message)
                    logger.info(
                        "job %s -> %s%s", message.job_id, status, " (reclaimed)" if message.reclaimed else ""
                    )
                loops += 1
                if loops % reconcile_every == 0:
                    self.reconcile()
        finally:
            self.close()


def _remote_permanent(exc: BaseException) -> bool:
    # Exceptions re-raised from the child process keep their type name in the message chain.
    return type(exc).__name__ in {"PermanentJobError", "MediaError", "ValueError", "LookupError"}


def _json(value: Any) -> str:
    import json

    return json.dumps(value, default=str)
