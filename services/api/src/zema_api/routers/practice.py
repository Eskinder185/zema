import uuid

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from zema_api.auth import CurrentUser, DbSession
from zema_api.models import AnalysisAlgorithm, MistakeEvent, PerformanceMetric, PracticeSession, VocalProfile
from zema_api.schemas import PracticeSessionCreate, PracticeSessionRead, VocalProfileCreate, VocalProfileRead

router = APIRouter(prefix="/api/v1", tags=["practice"])


def _algorithm_id(db: DbSession, key: str, version: str) -> uuid.UUID:
    algo = db.scalar(
        select(AnalysisAlgorithm.id).where(AnalysisAlgorithm.key == key, AnalysisAlgorithm.version == version)
    )
    if algo is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"Unknown algorithm {key}@{version}"
        )
    return algo


def _read(s: PracticeSession, m: PerformanceMetric | None) -> PracticeSessionRead:
    dims = m.dimensions or {} if m else {}
    return PracticeSessionRead(
        id=s.id,
        library_item_id=s.library_item_id,
        exercise_key=s.exercise_key,
        mode=s.mode,
        transposition_semitones=s.transposition_semitones,
        speed=s.speed,
        started_at=s.started_at,
        ended_at=s.ended_at,
        config_hash=s.scoring_config_hash,
        status=m.status if m else None,
        overall=m.overall if m else None,
        coverage=m.coverage if m else None,
        algorithm=dims.get("_algorithm"),
        dimensions={k: v for k, v in dims.items() if not k.startswith("_")},
    )


@router.post("/practice/sessions", response_model=PracticeSessionRead, status_code=status.HTTP_201_CREATED)
def create_session(body: PracticeSessionCreate, user: CurrentUser, db: DbSession) -> PracticeSessionRead:
    """Stores a practice session and its (client-computed, deterministic, versioned) score.

    Scores come from the open scoring code in @zema/music-engine; a learner can only
    affect their own history. Server-side re-scoring is planned with performance uploads.
    """
    if body.ended_at < body.started_at:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="ended_at precedes started_at")
    if body.score and body.score.status == "scored" and body.score.overall is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="A scored result needs an overall value"
        )
    session = PracticeSession(
        user_id=user.id,
        academy_id=body.academy_id or "mezmur",
        library_item_id=body.library_item_id,
        reference_contour_id=body.reference_contour_id,
        melody_version_id=body.melody_version_id,
        exercise_key=body.exercise_key,
        mode=body.mode,
        transposition_semitones=body.transposition_semitones,
        speed=body.speed,
        started_at=body.started_at,
        ended_at=body.ended_at,
        status="completed",
        latency_ms=body.latency_ms,
        latency_source=body.latency_source,
        input_device_label=body.input_device_label,
        client_sample_rate=body.client_sample_rate,
        scoring_config_hash=body.config_hash,
    )
    db.add(session)
    db.flush()
    metric = None
    if body.score:
        s = body.score
        metric = PerformanceMetric(
            session_id=session.id,
            user_id=user.id,
            scoring_algorithm_id=_algorithm_id(db, s.algorithm_key, s.algorithm_version),
            status=s.status,
            overall=s.overall if s.status == "scored" else None,
            coverage=s.coverage,
            dimensions={**s.dimensions, "_algorithm": f"{s.algorithm_key}@{s.algorithm_version}"},
            reasons=s.reasons,
        )
        db.add(metric)
        db.flush()
        for f in s.findings:
            try:
                start = float(f["start"])
                db.add(
                    MistakeEvent(
                        session_id=session.id,
                        metric_id=metric.id,
                        user_id=user.id,
                        kind=str(f["kind"])[:32],
                        start_s=start,
                        end_s=max(start, float(f["end"])),
                        magnitude=float(f.get("magnitude", 0)),
                        detail={k: v for k, v in f.items() if k not in {"kind", "start", "end", "magnitude"}},
                    )
                )
            except (KeyError, TypeError, ValueError) as exc:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Malformed finding"
                ) from exc
    db.commit()
    return _read(session, metric)


@router.get("/practice/sessions", response_model=list[PracticeSessionRead])
def list_sessions(
    user: CurrentUser,
    db: DbSession,
    library_item_id: uuid.UUID | None = None,
    exercise_key: str | None = Query(default=None, max_length=64),
    limit: int = Query(default=50, ge=1, le=500),
) -> list[PracticeSessionRead]:
    q = (
        select(PracticeSession, PerformanceMetric)
        .outerjoin(PerformanceMetric, PerformanceMetric.session_id == PracticeSession.id)
        .where(PracticeSession.user_id == user.id)
    )
    if library_item_id:
        q = q.where(PracticeSession.library_item_id == library_item_id)
    if exercise_key:
        q = q.where(PracticeSession.exercise_key == exercise_key)
    rows = db.execute(q.order_by(PracticeSession.started_at.desc()).limit(limit)).all()
    return [_read(s, m) for s, m in rows]


@router.post("/me/vocal-profiles", response_model=VocalProfileRead, status_code=status.HTTP_201_CREATED)
def create_vocal_profile(body: VocalProfileCreate, user: CurrentUser, db: DbSession) -> VocalProfile:
    lo, hi = body.comfortable_low_midi, body.comfortable_high_midi
    if lo is not None and hi is not None and lo > hi:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Comfortable range is inverted")
    profile = VocalProfile(
        user_id=user.id,
        lowest_midi=round(body.observed_low_midi) if body.observed_low_midi is not None else None,
        highest_midi=round(body.observed_high_midi) if body.observed_high_midi is not None else None,
        comfortable_low_midi=lo,
        comfortable_high_midi=hi,
        speaking_midi=body.speaking_midi,
        stability_cents=body.stability_cents,
        matching_error_cents=body.matching_error_cents,
        confidence=body.confidence,
        candidates=body.candidates,
        voiced_sample_count=body.voiced_sample_count,
        details=body.details,
        algorithm_id=_algorithm_id(db, "zema.voice-assessment", "1.0.0"),
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


@router.get("/me/vocal-profiles", response_model=list[VocalProfileRead])
def list_vocal_profiles(user: CurrentUser, db: DbSession) -> list[VocalProfile]:
    q = select(VocalProfile).where(VocalProfile.user_id == user.id).order_by(VocalProfile.measured_at.desc())
    return list(db.scalars(q.limit(20)))
