"""Worker loop with retries, reclaim of stalled messages and reconciliation."""

import logging
import signal
import socket
import uuid
from datetime import UTC, datetime, timedelta
from types import FrameType

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from zema_api.jobs.queue import JobQueue, QueueMessage
from zema_api.models import ProcessingJob
from zema_worker.handlers import HANDLERS

logger = logging.getLogger("zema.worker")
TERMINAL = {"succeeded", "failed", "cancelled"}


class Worker:
    def __init__(
        self, queue: JobQueue, session_factory: sessionmaker[Session], consumer: str | None = None
    ) -> None:
        self.queue = queue
        self.session_factory = session_factory
        self.consumer = consumer or f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"
        self._stop = False

    def _session(self) -> Session:
        session = self.session_factory()
        session.info["zema_system"] = True  # worker is a trusted system context (bypasses user RLS)
        return session

    def request_stop(self, _signum: int | None = None, _frame: FrameType | None = None) -> None:
        logger.info("stop requested")
        self._stop = True

    def reconcile(self) -> int:
        """Re-enqueue jobs whose Redis message may have been lost (queued too long, or stuck running)."""
        cutoff = datetime.now(UTC) - timedelta(milliseconds=self.queue.visibility_timeout_ms)
        with self._session() as db, db.begin():
            stuck = list(
                db.scalars(
                    select(ProcessingJob)
                    .where(
                        or_(
                            (ProcessingJob.status == "queued") & (ProcessingJob.updated_at < cutoff),
                            (ProcessingJob.status == "running") & (ProcessingJob.started_at < cutoff),
                        )
                    )
                    .with_for_update(skip_locked=True)
                )
            )
            for job in stuck:
                job.status = "queued"
                job.updated_at = datetime.now(UTC)
        for job in stuck:
            self.queue.enqueue(job.id)
        if stuck:
            logger.warning("reconciled %d job(s)", len(stuck))
        return len(stuck)

    def process(self, message: QueueMessage) -> str:
        """Process one message. Returns the resulting job status (or 'missing')."""
        with self._session() as db:
            with db.begin():
                job = db.get(ProcessingJob, message.job_id, with_for_update={"skip_locked": True})
                if job is None:
                    self.queue.ack(message.message_id)
                    return "missing"
                if job.status in TERMINAL:
                    self.queue.ack(message.message_id)  # duplicate delivery
                    return job.status
                job.status = "running"
                job.attempts += 1
                job.started_at = datetime.now(UTC)
                job_type, payload, attempts, max_attempts = (
                    job.type,
                    dict(job.payload),
                    job.attempts,
                    job.max_attempts,
                )

            handler = HANDLERS.get(job_type)
            try:
                if handler is None:
                    raise LookupError(f"no handler for job type {job_type!r}")
                result = handler(payload)
                values: dict[str, object] = {
                    "status": "succeeded",
                    "result": result,
                    "error": None,
                    "finished_at": datetime.now(UTC),
                }
                retry = False
            except Exception as exc:
                logger.exception("job %s failed (attempt %d/%d)", message.job_id, attempts, max_attempts)
                retry = attempts < max_attempts and not isinstance(exc, LookupError | ValueError)
                values = {
                    "status": "queued" if retry else "failed",
                    "error": f"{type(exc).__name__}: {exc}"[:2000],
                    "finished_at": None if retry else datetime.now(UTC),
                }
            with db.begin():
                db.execute(update(ProcessingJob).where(ProcessingJob.id == message.job_id).values(**values))
            if retry:
                self.queue.enqueue(message.job_id)
            self.queue.ack(message.message_id)
            return str(values["status"])

    def run(self, block_ms: int = 5000, reconcile_every: int = 60) -> None:
        self.queue.ensure_group()
        self.reconcile()
        signal.signal(signal.SIGINT, self.request_stop)
        signal.signal(signal.SIGTERM, self.request_stop)
        logger.info("worker %s consuming %s/%s", self.consumer, self.queue.stream, self.queue.group)
        loops = 0
        while not self._stop:
            for message in self.queue.read(self.consumer, count=1, block_ms=block_ms):
                status = self.process(message)
                logger.info(
                    "job %s -> %s%s", message.job_id, status, " (reclaimed)" if message.reclaimed else ""
                )
            loops += 1
            if loops % reconcile_every == 0:
                self.reconcile()
