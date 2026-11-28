"""My Studio: lyrics documents, collections/playlists, synchronised learner state and personal-data export."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Header, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.models import (
    Collection,
    LearnerState,
    LibraryItem,
    LyricsDocument,
    PerformanceMetric,
    PracticeSession,
    Profile,
    UserPreferences,
)

router = APIRouter(prefix="/api/v1/studio", tags=["studio"])
MAX_STATE_BYTES = 256_000
MAX_LYRICS_BYTES = 400_000


class LyricsWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    library_item_id: uuid.UUID | None = None
    language: str = Field(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", max_length=16)
    doc: dict[str, Any]
    expected_version: int | None = None


class LyricsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    library_item_id: uuid.UUID | None
    language: str
    doc: dict[str, Any]
    version: int
    updated_at: datetime


def _check_doc(doc: dict[str, Any]) -> None:
    import json

    if doc.get("schema") != "zema.lyrics/1" or not isinstance(doc.get("lines"), list):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a zema.lyrics/1 document")
    if len(doc["lines"]) > 2000 or len(json.dumps(doc)) > MAX_LYRICS_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Lyrics document too large")
    # Original text must be preserved: every line keeps its `original`.
    for line in doc["lines"]:
        if (
            not isinstance(line, dict)
            or not isinstance(line.get("original"), str)
            or not isinstance(line.get("text"), str)
        ):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Each line needs text and original"
            )


@router.get("/lyrics", response_model=list[LyricsRead])
def list_lyrics(
    user: CurrentUser, db: DbSession, library_item_id: uuid.UUID | None = None
) -> list[LyricsDocument]:
    q = select(LyricsDocument).where(LyricsDocument.owner_id == user.id)
    if library_item_id:
        q = q.where(LyricsDocument.library_item_id == library_item_id)
    return list(db.scalars(q.order_by(LyricsDocument.updated_at.desc()).limit(200)))


@router.put("/lyrics/{doc_id}", response_model=LyricsRead)
def put_lyrics(doc_id: uuid.UUID, body: LyricsWrite, user: CurrentUser, db: DbSession) -> LyricsDocument:
    _check_doc(body.doc)
    row = db.get(LyricsDocument, doc_id)
    try:
        if row is None:
            if body.library_item_id and (db.get(LibraryItem, body.library_item_id) is None):
                raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Library item not found")
            row = LyricsDocument(
                id=doc_id,
                owner_id=user.id,
                library_item_id=body.library_item_id,
                language=body.language,
                doc=body.doc,
                version=1,
            )
            db.add(row)
            db.flush()
        else:
            if body.expected_version is not None and body.expected_version != row.version:
                raise HTTPException(
                    status.HTTP_409_CONFLICT, detail="The lyrics changed elsewhere; reload before saving"
                )
            row.doc, row.language, row.version = body.doc, body.language, row.version + 1
        record_audit(
            db,
            actor_id=user.id,
            action="lyrics.save",
            entity_type="lyrics_document",
            entity_id=str(doc_id),
            metadata={"lines": len(body.doc["lines"])},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="That id is not available") from exc
    return row


@router.delete("/lyrics/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lyrics(doc_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    row = db.get(LyricsDocument, doc_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    db.delete(row)
    record_audit(
        db, actor_id=user.id, action="lyrics.delete", entity_type="lyrics_document", entity_id=str(doc_id)
    )
    db.commit()


class CollectionWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["collection", "playlist"] = "collection"
    items: list[dict[str, str]] = Field(default_factory=list, max_length=500)


class CollectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    kind: str
    items: list[Any]
    updated_at: datetime


@router.get("/collections", response_model=list[CollectionRead])
def list_collections(user: CurrentUser, db: DbSession) -> list[Collection]:
    return list(
        db.scalars(
            select(Collection).where(Collection.owner_id == user.id).order_by(Collection.updated_at.desc())
        )
    )


@router.put("/collections/{collection_id}", response_model=CollectionRead)
def put_collection(
    collection_id: uuid.UUID, body: CollectionWrite, user: CurrentUser, db: DbSession
) -> Collection:
    for it in body.items:
        if (
            set(it) - {"type", "id"}
            or it.get("type") not in ("library_item", "exercise")
            or not (0 < len(it.get("id", "")) <= 160)
        ):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Items must be {type: library_item|exercise, id}",
            )
    row = db.get(Collection, collection_id)
    try:
        if row is None:
            row = Collection(
                id=collection_id, owner_id=user.id, name=body.name, kind=body.kind, items=list(body.items)
            )
            db.add(row)
            db.flush()
        else:
            row.name, row.kind, row.items = body.name, body.kind, list(body.items)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="That id is not available") from exc
    return row


@router.delete("/collections/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_collection(collection_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    row = db.get(Collection, collection_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found")
    db.delete(row)
    db.commit()


class StateWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    data: dict[str, Any]
    base_version: int = Field(ge=0)


class StateRead(BaseModel):
    version: int
    data: dict[str, Any]
    updated_at: datetime | None


@router.get("/state", response_model=StateRead)
def read_state(user: CurrentUser, db: DbSession) -> StateRead:
    row = db.get(LearnerState, user.id)
    return (
        StateRead(version=row.version, data=row.data, updated_at=row.updated_at)
        if row
        else StateRead(version=0, data={}, updated_at=None)
    )


@router.put("/state", response_model=StateRead)
def write_state(body: StateWrite, user: CurrentUser, db: DbSession) -> StateRead:
    """Optimistic concurrency: a stale `base_version` is a 409 (no silent overwrites between devices)."""
    import json

    if len(json.dumps(body.data)) > MAX_STATE_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="State too large")
    row = db.get(LearnerState, user.id)
    current = row.version if row else 0
    if body.base_version != current:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={"message": "State changed on another device", "server_version": current},
        )
    if row is None:
        row = LearnerState(user_id=user.id, data=body.data, version=1)
        db.add(row)
    else:
        row.data, row.version = body.data, row.version + 1
    db.commit()
    return StateRead(version=row.version, data=row.data, updated_at=row.updated_at)


@router.get("/export")
def export_data(
    user: CurrentUser, db: DbSession, response: Response, limit: Annotated[int, Query(ge=1, le=5000)] = 2000
) -> dict[str, Any]:
    """Portable export of stored personal data (metadata and results; audio is downloaded per item)."""
    response.headers["Content-Disposition"] = 'attachment; filename="zema-export.json"'
    profile = db.get(Profile, user.id)
    prefs = db.get(UserPreferences, user.id)
    state = db.get(LearnerState, user.id)
    sessions = db.scalars(
        select(PracticeSession)
        .where(PracticeSession.user_id == user.id)
        .order_by(PracticeSession.started_at.desc())
        .limit(limit)
    ).all()
    metrics = db.scalars(
        select(PerformanceMetric).where(PerformanceMetric.user_id == user.id).limit(limit)
    ).all()
    items = db.scalars(
        select(LibraryItem).where(LibraryItem.owner_id == user.id, LibraryItem.deleted_at.is_(None))
    ).all()
    return {
        "schema": "zema.export/1",
        "exported_at": datetime.now(UTC).isoformat(),
        "profile": {"display_name": profile.display_name} if profile else None,
        "preferences": {
            c.name: getattr(prefs, c.name)
            for c in UserPreferences.__table__.columns
            if c.name not in ("user_id",)
        }
        if prefs
        else None,
        "learner_state": state.data if state else None,
        "library_items": [
            {
                "id": str(i.id),
                "title_am": i.title_am,
                "title_en": i.title_en,
                "performer": i.performer,
                "rights_status": i.rights_status,
                "created_at": i.created_at.isoformat(),
            }
            for i in items
        ],
        "lyrics": [
            {"id": str(d.id), "language": d.language, "doc": d.doc}
            for d in db.scalars(select(LyricsDocument).where(LyricsDocument.owner_id == user.id))
        ],
        "collections": [
            {"name": c.name, "kind": c.kind, "items": c.items}
            for c in db.scalars(select(Collection).where(Collection.owner_id == user.id))
        ],
        "practice_sessions": [
            {
                "id": str(s.id),
                "started_at": s.started_at.isoformat(),
                "ended_at": s.ended_at.isoformat() if s.ended_at else None,
                "academy": s.academy_id,
                "exercise_key": s.exercise_key,
                "config_hash": s.scoring_config_hash,
            }
            for s in sessions
        ],
        "performance_metrics": [
            {
                "session_id": str(m.session_id),
                "status": m.status,
                "overall": m.overall,
                "coverage": m.coverage,
                "dimensions": m.dimensions,
            }
            for m in metrics
        ],
        "notes": "Audio recordings are not included in this file; download them from each library item.",
    }


_ = Header
