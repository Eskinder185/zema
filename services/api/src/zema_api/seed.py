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
    {
        "key": "zema.mpm",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {"cutoff": 0.93},
        "description": "McLeod pitch method (@zema/audio-engine).",
    },
    {
        "key": "zema.pitch-tracker",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {
            "estimator": "mpm",
            "decimate_to_hz": 16000,
            "voiced_on": 0.86,
            "voiced_off": 0.72,
            "smoothing": 3,
        },
        "description": "Real-time tracker: decimation, hysteresis voicing, octave mitigation, median smoothing.",
    },
    {
        "key": "zema.pitch-tracker",
        "version": "1.1.0",
        "kind": "pitch",
        "parameters": {
            "estimator": "mpm",
            "decimate_to_hz": 16000,
            "voiced_on": 0.86,
            "voiced_off": 0.72,
            "smoothing": 3,
            "max_noise_floor_dbfs": -45,
        },
        "description": "As 1.0.0, with a ceiling on the learned noise floor so a loud start cannot gate out a steady note.",
    },
    {
        "key": "zema.vocal-score",
        "version": "1.0.0",
        "kind": "scoring",
        "parameters": {"profiles": ["beginner", "intermediate", "advanced"], "alignment": "constrained-dtw"},
        "description": "Confidence-aware vocal rubric with separate timing (@zema/music-engine).",
    },
    {
        "key": "zema.voice-assessment",
        "version": "1.0.0",
        "kind": "range",
        "parameters": {"held_note_s": 0.25},
        "description": "Voice Discovery: observed vs comfortable range, matching, stability.",
    },
    {
        "key": "zema.onset-flux",
        "version": "1.0.0",
        "kind": "onset",
        "parameters": {"frame": 1024, "hop": 256},
        "description": "Spectral flux + energy onset detection (@zema/audio-engine).",
    },
    {
        "key": "zema.latency-clicks",
        "version": "1.0.0",
        "kind": "alignment",
        "parameters": {"clicks": 8},
        "description": "Click-train round-trip latency calibration.",
    },
    {
        "key": "zema.event-match",
        "version": "1.0.0",
        "kind": "scoring",
        "parameters": {
            "matching": "monotone-dp-one-to-one",
            "tolerance_ms": {"beginner": 150, "intermediate": 100, "advanced": 60},
        },
        "description": "Instrument event matching and rhythm scoring (@zema/music-engine).",
    },
    {
        "key": "zema.percussion-onset",
        "version": "1.0.0",
        "kind": "onset",
        "parameters": {"min_ioi_s": 0.06, "noise_gate": "peak > max(0.01, 4x noise floor)"},
        "description": "Percussion strike detection with spectral features and calibration-based classes.",
    },
    {
        "key": "zema.string-pitch",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {"estimator": "mpm", "subwindows": 3, "min_confidence": 0.75, "octave_check": True},
        "description": "Harmonic-aware plucked-string pitch with octave-ambiguity reporting.",
    },
    {
        "key": "zema.reference-pipeline",
        "version": "1.0.0",
        "kind": "pitch",
        "parameters": {"analysis_sr": 16000, "hop": 160, "estimator": "zema.pyin@1.0.0"},
        "description": "Reference-recording analysis pipeline (zema_audio.pipeline).",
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
