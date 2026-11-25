import json
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import select

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.jobs.queue import queue_from_settings
from zema_api.models import LibraryItem, MediaAsset, ProcessingJob, User
from zema_api.schemas import DuplicateUpload, LibraryItemMeta, LibraryItemPatch, LibraryItemRead
from zema_api.storage import storage_from_settings
from zema_api.storage.keys import FORMAT_MIME, original_key
from zema_api.uploads import spool_upload

router = APIRouter(prefix="/api/v1/library", tags=["library"])
SettingsDep = Annotated[Settings, Depends(get_settings)]


def _read(db: DbSession, item: LibraryItem) -> LibraryItemRead:
    out = LibraryItemRead.model_validate(item)
    if item.media_asset_id:
        media = db.get(MediaAsset, item.media_asset_id)
        if media:
            out.original_filename, out.size_bytes = media.original_filename, media.size_bytes
    if item.playback_asset_id:
        pb = db.get(MediaAsset, item.playback_asset_id)
        out.duration_s = pb.duration_s if pb else None
    return out


def _require_title(title_am: str | None, title_en: str | None) -> None:
    if not (title_am or title_en):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Provide an Amharic or English title"
        )


def _enqueue_analysis(
    db: DbSession, user: User, item: LibraryItem, settings: Settings, key: str
) -> ProcessingJob:
    job = ProcessingJob(
        owner_id=user.id,
        type="audio.analyze_reference",
        payload={"library_item_id": str(item.id)},
        max_attempts=settings.job_max_attempts,
        idempotency_key=key,
    )
    db.add(job)
    db.flush()
    item.latest_job_id = job.id
    item.processing_status = "queued"
    return job


def _dispatch(job_id: uuid.UUID) -> None:
    queue = queue_from_settings()
    if queue is None:
        return  # the worker's reconciler delivers queued rows later
    try:
        queue.ensure_group()
        queue.enqueue(job_id)
    except Exception:  # noqa: S110 — row stays queued; reconciler re-delivers
        pass


@router.post(
    "/uploads",
    response_model=LibraryItemRead,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"model": DuplicateUpload}, 413: {}, 415: {}},
)
async def upload(
    user: CurrentUser,
    db: DbSession,
    settings: SettingsDep,
    file: Annotated[UploadFile, File()],
    metadata: Annotated[str, Form()] = "{}",
) -> LibraryItemRead | JSONResponse:
    try:
        meta = LibraryItemMeta.model_validate(json.loads(metadata or "{}"))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Invalid metadata") from exc
    _require_title(meta.title_am, meta.title_en)
    spooled = await spool_upload(file, settings.max_upload_mb * (1 << 20))
    try:
        dup = db.scalar(
            select(LibraryItem)
            .join(MediaAsset, MediaAsset.id == LibraryItem.media_asset_id)
            .where(
                MediaAsset.owner_id == user.id,
                MediaAsset.checksum_sha256 == spooled.sha256,
                MediaAsset.variant == "original",
                MediaAsset.deleted_at.is_(None),
                LibraryItem.deleted_at.is_(None),
            )
        )
        if dup is not None:
            return JSONResponse(
                status_code=status.HTTP_409_CONFLICT,
                content={
                    "detail": "This recording is already in your library",
                    "existing_item_id": str(dup.id),
                },
            )
        key = original_key(user.id, spooled.sha256, spooled.fmt)
        storage_from_settings(settings).put(key, spooled.path.read_bytes(), FORMAT_MIME[spooled.fmt])
    finally:
        spooled.path.unlink(missing_ok=True)

    media = db.scalar(select(MediaAsset).where(MediaAsset.storage_key == key))
    if media is None:
        media = MediaAsset(
            owner_id=user.id,
            kind="audio",
            storage_key=key,
            content_type=FORMAT_MIME[spooled.fmt],
            size_bytes=spooled.size,
            checksum_sha256=spooled.sha256,
            visibility="private",
            variant="original",
            original_filename=spooled.filename,
        )
        db.add(media)
    else:  # re-upload after deleting an earlier item: revive the asset row
        media.deleted_at = None
        media.original_filename = spooled.filename
    db.flush()
    item = LibraryItem(owner_id=user.id, media_asset_id=media.id, **meta.model_dump())
    db.add(item)
    db.flush()
    job = _enqueue_analysis(db, user, item, settings, f"analyze:{item.id}")
    record_audit(
        db,
        actor_id=user.id,
        action="library.upload",
        entity_type="library_item",
        entity_id=str(item.id),
        metadata={"format": spooled.fmt, "size": spooled.size},
    )
    db.commit()
    _dispatch(job.id)
    db.refresh(item)
    return _read(db, item)


@router.post("/items", response_model=LibraryItemRead, status_code=status.HTTP_201_CREATED)
def create_link_item(body: LibraryItemMeta, user: CurrentUser, db: DbSession) -> LibraryItemRead:
    """Link-only item (e.g. a YouTube URL for attribution). Never downloaded, never analysed."""
    _require_title(body.title_am, body.title_en)
    if not body.external_url:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="external_url is required for link items"
        )
    item = LibraryItem(owner_id=user.id, **body.model_dump())
    db.add(item)
    record_audit(db, actor_id=user.id, action="library.link", entity_type="library_item", entity_id=None)
    db.commit()
    db.refresh(item)
    return _read(db, item)


@router.get("/items", response_model=list[LibraryItemRead])
def list_items(user: CurrentUser, db: DbSession) -> list[LibraryItemRead]:
    items = db.scalars(
        select(LibraryItem)
        .where(LibraryItem.owner_id == user.id, LibraryItem.deleted_at.is_(None))
        .order_by(LibraryItem.created_at.desc())
    )
    return [_read(db, i) for i in items]


def _get_owned(db: DbSession, user: User, item_id: uuid.UUID) -> LibraryItem:
    item = db.get(LibraryItem, item_id)  # RLS already hides other users' items
    if item is None or item.owner_id != user.id or item.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Item not found")
    return item


@router.get("/items/{item_id}", response_model=LibraryItemRead)
def get_item(item_id: uuid.UUID, user: CurrentUser, db: DbSession) -> LibraryItemRead:
    return _read(db, _get_owned(db, user, item_id))


@router.patch("/items/{item_id}", response_model=LibraryItemRead)
def patch_item(
    item_id: uuid.UUID, body: LibraryItemPatch, user: CurrentUser, db: DbSession
) -> LibraryItemRead:
    item = _get_owned(db, user, item_id)
    changes = body.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(item, field, value)
    _require_title(item.title_am, item.title_en)
    record_audit(
        db,
        actor_id=user.id,
        action="library.update",
        entity_type="library_item",
        entity_id=str(item.id),
        metadata={"fields": sorted(changes)},
    )
    db.commit()
    db.refresh(item)
    return _read(db, item)


@router.post("/items/{item_id}/reanalyze", response_model=LibraryItemRead)
def reanalyze(item_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep) -> LibraryItemRead:
    item = _get_owned(db, user, item_id)
    if item.media_asset_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Link-only items cannot be analysed")
    job = _enqueue_analysis(db, user, item, settings, f"reanalyze:{item.id}:{datetime.now(UTC).isoformat()}")
    db.commit()
    _dispatch(job.id)
    db.refresh(item)
    return _read(db, item)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(item_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep) -> Response:
    """Deletes the item and removes its stored audio and playback derivative from storage."""
    item = _get_owned(db, user, item_id)
    storage = storage_from_settings(settings)
    now = datetime.now(UTC)
    for asset_id in {item.media_asset_id, item.playback_asset_id} - {None}:
        media = db.get(MediaAsset, asset_id)
        if media is None:
            continue
        shared = db.scalar(
            select(LibraryItem.id).where(
                LibraryItem.id != item.id,
                LibraryItem.deleted_at.is_(None),
                (LibraryItem.media_asset_id == media.id) | (LibraryItem.playback_asset_id == media.id),
            )
        )
        if shared is None:
            storage.delete(media.storage_key)
            media.deleted_at = now
    if item.latest_job_id:
        job = db.get(ProcessingJob, item.latest_job_id)
        if job and job.status in {"queued", "running"}:
            job.cancel_requested = True
    item.deleted_at = now
    record_audit(
        db, actor_id=user.id, action="library.delete", entity_type="library_item", entity_id=str(item.id)
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
