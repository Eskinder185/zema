import json
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import func, select

from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.models import ReferenceMelodyVersion, ReferencePitchContour, User
from zema_api.schemas import AnalysisRead, MelodyVersionCreate, MelodyVersionRead
from zema_api.storage import StorageError, storage_from_settings

router = APIRouter(prefix="/api/v1/analyses", tags=["analysis"])
SettingsDep = Annotated[Settings, Depends(get_settings)]

ALLOWED_OPS = {
    "shift-cents",
    "octave",
    "silence",
    "set-flat",
    "restore",
    "add-region",
    "update-region",
    "remove-region",
    "set-lyric",
    "remove-lyric",
}


def _contour(db: DbSession, user: User, analysis_id: uuid.UUID) -> ReferencePitchContour:
    c = db.get(ReferencePitchContour, analysis_id)  # RLS: own or platform analyses
    if c is None or (c.owner_id is not None and c.owner_id != user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Analysis not found")
    return c


@router.get("/{analysis_id}", response_model=AnalysisRead)
def get_analysis(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> AnalysisRead:
    c = _contour(db, user, analysis_id)
    return AnalysisRead(
        id=c.id,
        media_asset_id=c.media_asset_id,
        reliable=c.reliable,
        verification_status=c.verification_status,
        config_hash=c.config_hash,
        frame_count=c.frame_count,
        sample_rate=c.sample_rate,
        hop_length=c.hop_length,
        summary=c.summary,
        report=c.report,
        created_at=c.created_at,
        superseded_by_id=c.superseded_by_id,
    )


def _artifact(key: str | None, settings: Settings) -> Response:
    if not key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Artifact not available")
    try:
        data = storage_from_settings(settings).get(key)
    except StorageError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Artifact deleted or missing") from exc
    return Response(data, media_type="application/json", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/{analysis_id}/melody", response_class=Response)
def get_melody(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep) -> Response:
    """Extracted base melody (`zema.reference-melody/1`); versions' operations are applied client-side."""
    return _artifact(_contour(db, user, analysis_id).data_storage_key, settings)


@router.get("/{analysis_id}/waveform", response_class=Response)
def get_waveform(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: SettingsDep) -> Response:
    return _artifact(_contour(db, user, analysis_id).waveform_storage_key, settings)


@router.get("/{analysis_id}/versions", response_model=list[MelodyVersionRead])
def list_versions(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> list[ReferenceMelodyVersion]:
    _contour(db, user, analysis_id)
    q = select(ReferenceMelodyVersion).where(ReferenceMelodyVersion.contour_id == analysis_id)
    return list(db.scalars(q.order_by(ReferenceMelodyVersion.version)))


def _validate_ops(ops: list[dict[str, Any]]) -> None:
    for op in ops:
        if op.get("op") not in ALLOWED_OPS:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"Unsupported operation {op.get('op')!r}"
            )
    if len(json.dumps(ops)) > 2_000_000:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Edit history too large")


@router.post("/{analysis_id}/versions", response_model=MelodyVersionRead, status_code=status.HTTP_201_CREATED)
def create_version(
    analysis_id: uuid.UUID, body: MelodyVersionCreate, user: CurrentUser, db: DbSession
) -> ReferenceMelodyVersion:
    c = _contour(db, user, analysis_id)
    if c.owner_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Only the owner can edit this melody")
    _validate_ops(body.operations)
    current = (
        db.scalar(
            select(func.max(ReferenceMelodyVersion.version)).where(ReferenceMelodyVersion.contour_id == c.id)
        )
        or 0
    )
    v = ReferenceMelodyVersion(
        contour_id=c.id,
        owner_id=user.id,
        version=current + 1,
        parent_version=body.parent_version,
        label=body.label,
        variant_label=body.variant_label,
        operations=body.operations,
        created_by=user.id,
    )
    db.add(v)
    record_audit(
        db,
        actor_id=user.id,
        action="melody.version",
        entity_type="reference_pitch_contour",
        entity_id=str(c.id),
        metadata={"version": current + 1, "ops": len(body.operations)},
    )
    db.commit()
    db.refresh(v)
    return v


@router.post("/{analysis_id}/versions/{version}/approve", response_model=MelodyVersionRead)
def approve_version(
    analysis_id: uuid.UUID, version: int, user: CurrentUser, db: DbSession
) -> ReferenceMelodyVersion:
    """Personal approval for practice. Public/authoritative approval needs the review workflow (Phase 4)."""
    c = _contour(db, user, analysis_id)
    v = db.scalar(
        select(ReferenceMelodyVersion).where(
            ReferenceMelodyVersion.contour_id == c.id, ReferenceMelodyVersion.version == version
        )
    )
    if v is None or v.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Version not found")
    v.status, v.approved_by, v.approved_at = "approved", user.id, datetime.now(UTC)
    record_audit(
        db,
        actor_id=user.id,
        action="melody.approve",
        entity_type="reference_pitch_contour",
        entity_id=str(c.id),
        metadata={"version": version},
    )
    db.commit()
    db.refresh(v)
    return v
