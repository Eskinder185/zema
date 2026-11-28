"""Data ownership operations: removing stored media, retention purges and account deletion.

All functions take a SYSTEM-context session (they act across rows the learner owns, including ones RLS would
hide from a request handler) and are only called after the API or the worker has authorised the caller.
"""

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select, text, update
from sqlalchemy.orm import Session

from zema_api.audit import record_audit
from zema_api.models import (
    Collection,
    ContentItem,
    LearnerState,
    LibraryItem,
    LyricsDocument,
    MediaAsset,
    PracticeSession,
    ProcessingJob,
    Profile,
    Share,
    User,
    UserPreferences,
    UserRole,
)
from zema_api.models.phase4 import AiProviderConfig, Assignment
from zema_api.storage import StorageBackend

logger = logging.getLogger("zema.privacy")


def remove_item_media(db: Session, storage: StorageBackend, item: LibraryItem, now: datetime) -> None:
    """Deletes an item's stored audio and playback derivative (unless another live item shares the asset)."""
    for asset_id in {item.media_asset_id, item.playback_asset_id} - {None}:
        media = db.get(MediaAsset, asset_id)
        if media is None or media.deleted_at is not None:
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


def purge_expired_recordings(db: Session, storage: StorageBackend, now: datetime | None = None) -> int:
    """Deletes imports older than the owner's chosen retention period. Returns the number of items removed."""
    now = now or datetime.now(UTC)
    rows = db.execute(
        select(LibraryItem, UserPreferences.recording_retention_days)
        .join(UserPreferences, UserPreferences.user_id == LibraryItem.owner_id)
        .where(LibraryItem.deleted_at.is_(None), UserPreferences.recording_retention_days.is_not(None))
    ).all()
    removed = 0
    for item, days in rows:
        if days is not None and item.created_at < now - timedelta(days=days):
            remove_item_media(db, storage, item, now)
            item.deleted_at = now
            record_audit(
                db,
                actor_id=None,
                action="library.retention_purge",
                entity_type="library_item",
                entity_id=str(item.id),
                metadata={"days": days},
            )
            removed += 1
    return removed


def delete_account(db: Session, storage: StorageBackend, user_id: uuid.UUID) -> dict[str, Any]:
    """Erases a learner's personal data and anonymises the account row.

    The users row itself is kept (as `deleted-<uuid>` with no e-mail) because published content and the
    append-only audit trail reference it; those hold no personal data. Non-public items are deleted.
    """
    now = datetime.now(UTC)
    counts: dict[str, int] = {}
    items = db.scalars(select(LibraryItem).where(LibraryItem.owner_id == user_id)).all()
    for item in items:
        remove_item_media(db, storage, item, now)
    sessions = db.scalars(
        select(PracticeSession.recording_asset_id).where(
            PracticeSession.user_id == user_id, PracticeSession.recording_asset_id.is_not(None)
        )
    ).all()
    for asset_id in sessions:
        media = db.get(MediaAsset, asset_id)
        if media is not None and media.deleted_at is None:
            storage.delete(media.storage_key)
            media.deleted_at = now
    # Jobs first (they reference library items), then everything the learner owns.
    for model, col in (
        (ProcessingJob, ProcessingJob.owner_id),
        (PracticeSession, PracticeSession.user_id),
        (LibraryItem, LibraryItem.owner_id),
        (LyricsDocument, LyricsDocument.owner_id),
        (Collection, Collection.owner_id),
        (LearnerState, LearnerState.user_id),
        (AiProviderConfig, AiProviderConfig.user_id),
        (Assignment, Assignment.learner_id),
        (Assignment, Assignment.instructor_id),
        (Share, Share.learner_id),
        (Share, Share.instructor_id),
        (UserRole, UserRole.user_id),
    ):
        res = db.execute(delete(model).where(col == user_id))
        counts[model.__tablename__] = counts.get(model.__tablename__, 0) + int(
            getattr(res, "rowcount", 0) or 0
        )
    # Unpublished authored content is withdrawn; published/archived items keep the pseudonymous owner id.
    res = db.execute(
        delete(ContentItem).where(
            ContentItem.owner_id == user_id,
            ContentItem.state.in_(
                (
                    "draft",
                    "processing",
                    "needs-technical-review",
                    "needs-content-review",
                    "approved",
                    "rejected",
                )
            ),
        )
    )
    counts["content_items"] = int(getattr(res, "rowcount", 0) or 0)
    for table, column in (
        ("vocal_profiles", "user_id"),
        ("favorites", "user_id"),
        ("recommendations", "user_id"),
        ("user_achievements", "user_id"),
    ):
        res = db.execute(text(f"DELETE FROM {table} WHERE {column} = :u"), {"u": user_id})  # noqa: S608 — fixed identifiers
        counts[table] = int(getattr(res, "rowcount", 0) or 0)
    db.execute(delete(UserPreferences).where(UserPreferences.user_id == user_id))
    db.execute(delete(Profile).where(Profile.user_id == user_id))
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(email=None, external_subject=f"deleted-{uuid.uuid4().hex}", deleted_at=now)
    )
    record_audit(
        db,
        actor_id=user_id,
        action="account.delete",
        entity_type="user",
        entity_id=str(user_id),
        metadata={"counts": counts},
    )
    logger.info("account deleted", extra={"fields": {"tables": len(counts)}})
    return counts
