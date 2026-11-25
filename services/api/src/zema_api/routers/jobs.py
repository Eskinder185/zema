import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.jobs.queue import queue_from_settings
from zema_api.models import ProcessingJob
from zema_api.schemas import JobCreate, JobRead

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"])


@router.post("", response_model=JobRead, status_code=status.HTTP_202_ACCEPTED)
def create_job(
    body: JobCreate, user: CurrentUser, db: DbSession, settings: Annotated[Settings, Depends(get_settings)]
) -> ProcessingJob:
    queue = queue_from_settings()
    if queue is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Job queue not configured")
    job = ProcessingJob(
        owner_id=user.id, type=body.type, payload=body.payload, max_attempts=settings.job_max_attempts
    )
    db.add(job)
    record_audit(
        db,
        actor_id=user.id,
        action="job.create",
        entity_type="processing_job",
        entity_id=None,
        metadata={"type": body.type},
    )
    db.commit()  # commit before enqueueing so the worker always finds the row
    try:
        queue.ensure_group()
        queue.enqueue(job.id)
    except Exception as exc:
        # The row stays 'queued'; the worker's reconciler re-enqueues it when Redis is back.
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Job queue unavailable") from exc
    db.refresh(job)
    return job


@router.post("/{job_id}/cancel", response_model=JobRead)
def cancel_job(job_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ProcessingJob:
    job = db.get(ProcessingJob, job_id)
    if job is None or job.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Job not found")
    if job.status in {"queued", "running"}:
        job.cancel_requested = True
        if job.status == "queued":
            job.status, job.stage = "cancelled", "cancelled"
        record_audit(
            db, actor_id=user.id, action="job.cancel", entity_type="processing_job", entity_id=str(job.id)
        )
        db.commit()
        db.refresh(job)
    return job


@router.get("/{job_id}", response_model=JobRead)
def get_job(job_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ProcessingJob:
    job = db.get(ProcessingJob, job_id)  # RLS hides other users' jobs
    if job is None or job.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Job not found")
    return job
