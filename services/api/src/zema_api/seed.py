"""Idempotent seed of reference catalog data from content/catalog/*.json and the algorithm registry."""

import json
from pathlib import Path
from typing import Any

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from zema_api.models import Academy, AnalysisAlgorithm, Instrument, InstrumentTuningProfile, LearningPathway

#: Every algorithm whose output may be persisted. Keep in sync with
#: @zema/audio-engine, @zema/music-engine and zema_audio (DATA_MODEL.md §5).
ALGORITHMS: list[dict[str, Any]] = [
    {
        "key": "zema.yin",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {"threshold": 0.12},
        "description": "Browser YIN F0 estimator (@zema/audio-engine).",
    },
    {
        "key": "zema.pyin",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {"hop_length": 256, "frame_length": 2048},
        "description": "Server pYIN via librosa (zema_audio.estimate_f0).",
    },
    {
        "key": "zema.pitch-accuracy",
        "version": "0.1.0",
        "kind": "scoring",
        "parameters": {"tolerance_cents": 50},
        "description": "Percentage of voiced reference frames within tolerance (@zema/music-engine).",
    },
    {
        "key": "zema.onset-timing",
        "version": "0.1.0",
        "kind": "scoring",
        "parameters": {"tolerance_s": 0.06},
        "description": "Greedy onset matching (@zema/music-engine).",
    },
    {
        "key": "zema.vocal-range",
        "version": "0.1.0",
        "kind": "range",
        "parameters": {"min_span_semitones": 7},
        "description": "Guarded vocal range estimate (@zema/music-engine estimateVocalRange).",
    },
]


def _load(content_dir: Path, name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((content_dir / "catalog" / name).read_text(encoding="utf-8"))
    return data


def _upsert(db: Session, model: Any, rows: list[dict[str, Any]], key: list[str]) -> None:
    if not rows:
        return
    stmt = insert(model).values(rows)
    update_cols = {c: stmt.excluded[c] for c in rows[0] if c not in key}
    db.execute(stmt.on_conflict_do_update(index_elements=key, set_=update_cols))


def seed_catalog(db: Session, content_dir: Path) -> dict[str, int]:
    instruments = _load(content_dir, "instruments.json")["instruments"]
    academies = _load(content_dir, "academies.json")["academies"]
    pathways = _load(content_dir, "pathways.json")["pathways"]

    _upsert(
        db,
        Instrument,
        [
            {
                "id": i["id"],
                "family": i["family"],
                "name": i["name"],
                "description": i.get("description"),
                "string_count": i.get("strings"),
                "analysis": i["analysis"],
            }
            for i in instruments
        ],
        ["id"],
    )
    profiles = [
        {
            "id": p["id"],
            "instrument_id": i["id"],
            "qenet": p.get("qenet"),
            "review_status": p["status"],
            "notes": p.get("note"),
            "string_targets": None,
            "version": 1,
        }
        for i in instruments
        for p in i["tuningProfiles"]
    ]
    _upsert(db, InstrumentTuningProfile, profiles, ["id"])
    _upsert(
        db,
        Academy,
        [
            {
                "id": a["id"],
                "sort_order": a["order"],
                "instrument_id": a["instrumentId"],
                "name": a["name"],
                "tagline": a["tagline"],
                "focus_areas": a["focusAreas"],
                "levels": a["levels"],
                "curriculum_status": a["curriculumStatus"],
                "lessons_planned_phase": a["lessonsPlannedPhase"],
            }
            for a in academies
        ],
        ["id"],
    )
    _upsert(
        db,
        LearningPathway,
        [
            {
                "id": p["id"],
                "audience": p["audience"],
                "name": p["name"],
                "summary": p["summary"],
                "steps": p["steps"],
                "sort_order": n,
                "publication_status": "draft",
            }
            for n, p in enumerate(pathways)
        ],
        ["id"],
    )
    _upsert(db, AnalysisAlgorithm, ALGORITHMS, ["key", "version"])
    return {
        "instruments": len(instruments),
        "tuning_profiles": len(profiles),
        "academies": len(academies),
        "pathways": len(pathways),
        "algorithms": len(ALGORITHMS),
    }
