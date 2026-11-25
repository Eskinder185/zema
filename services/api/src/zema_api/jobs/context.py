"""Execution context passed to job handlers: progress reporting, cancellation and storage."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from zema_api.config import Settings
from zema_api.storage import StorageBackend


class JobCancelled(Exception):  # noqa: N818 — control-flow signal, not an error
    """Raised by ``check_cancelled`` when a user cancelled the job."""


class PermanentJobError(Exception):
    """Failure that retrying cannot fix (invalid media, bad payload)."""


@dataclass
class JobContext:
    job_id: uuid.UUID
    session_factory: sessionmaker[Session]
    storage: StorageBackend
    settings: Settings
    owner_id: uuid.UUID | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    def session(self) -> Session:
        s = self.session_factory()
        s.info["zema_system"] = True
        return s

    def progress(self, percent: int, stage: str) -> None:
        with self.session() as db, db.begin():
            db.execute(
                text(
                    "UPDATE processing_jobs SET progress = :p, stage = :s, updated_at = now() WHERE id = :id"
                ),
                {"p": max(0, min(100, int(percent))), "s": stage[:48], "id": self.job_id},
            )

    def check_cancelled(self) -> None:
        with self.session() as db:
            if db.execute(
                text("SELECT cancel_requested FROM processing_jobs WHERE id = :id"), {"id": self.job_id}
            ).scalar():
                raise JobCancelled()
