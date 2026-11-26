import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse, RedirectResponse, Response
from sqlalchemy import select

from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.db import system_session
from zema_api.media_tokens import sign, verify
from zema_api.models import LibraryItem, MediaAsset, Share
from zema_api.schemas import MediaUrl
from zema_api.storage import LocalStorage, S3Storage, storage_from_settings

router = APIRouter(prefix="/api/v1/media", tags=["media"])
SettingsDep = Annotated[Settings, Depends(get_settings)]


@router.get("/{asset_id}/url", response_model=MediaUrl)
def media_url(asset_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep) -> MediaUrl:
    """Issues a short-lived signed URL (HTML audio elements cannot send auth headers)."""
    media = db.get(MediaAsset, asset_id)  # RLS: own media or public platform media
    if media is None or media.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Media not found")
    token, expires = sign(settings, media.id, user.id)
    return MediaUrl(
        url=f"/api/v1/media/{media.id}/content?token={token}",
        expires_at=datetime.fromtimestamp(expires, UTC),
        content_type=media.content_type,
    )


@router.get("/{asset_id}/content", response_model=None)
def media_content(
    asset_id: uuid.UUID,
    settings: SettingsDep,
    token: Annotated[str, Query(max_length=512)],
) -> Response:
    user_id = verify(settings, token, asset_id)
    if user_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Invalid or expired media link")
    with system_session() as db:
        media = db.get(MediaAsset, asset_id)
        if media is None or media.deleted_at is not None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Media not found")
        allowed = media.owner_id == user_id or (media.owner_id is None and media.visibility == "public")
        if not allowed:
            # A learner-shared recording: re-checked on every fetch so revoking takes effect immediately.
            allowed = (
                db.scalar(
                    select(Share.id)
                    .join(LibraryItem, LibraryItem.id == Share.target_id)
                    .where(
                        Share.status == "active",
                        Share.target_type == "library_item",
                        Share.instructor_id == user_id,
                        (LibraryItem.playback_asset_id == asset_id)
                        | (LibraryItem.media_asset_id == asset_id),
                    )
                )
                is not None
            )
        if not allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Not allowed")
        key, content_type = media.storage_key, media.content_type
    storage = storage_from_settings(settings)
    headers = {"Cache-Control": "private, max-age=600"}
    if isinstance(storage, LocalStorage):
        path = storage.path_for(key)
        if not path.is_file():
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Media file missing")
        return FileResponse(path, media_type=content_type, headers=headers)  # supports HTTP Range
    if isinstance(storage, S3Storage):
        url = storage.presigned_get_url(key, expires_s=300)
        if not url:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail="Storage unavailable")
        return RedirectResponse(url, status_code=status.HTTP_307_TEMPORARY_REDIRECT)
    return Response(storage.get(key), media_type=content_type, headers=headers)
