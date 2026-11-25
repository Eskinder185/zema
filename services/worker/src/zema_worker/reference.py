"""`audio.analyze_reference` — the reference processing pipeline for an imported recording.

Stages: validate → integrity hash → decode (bounded) → playback derivative →
quality → texture → pYIN contour → phrases/notes → rhythm → waveform →
versioned immutable artifacts → library item status. Cached by
(content hash, analysis-config hash): unchanged media is never re-analysed.
The import stays playable even when melody extraction fails or is unreliable.
"""

import hashlib
import json
import tempfile
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session, sessionmaker

from zema_api.jobs.context import JobContext, PermanentJobError
from zema_api.models import AnalysisAlgorithm, LibraryItem, MediaAsset, ReferencePitchContour
from zema_api.storage.keys import analysis_prefix, playback_key
from zema_audio import pipeline


def _lyric_lines(lyrics: dict[str, Any]) -> list[str]:
    for key in ("am", "gez", "en", "translit"):
        value = lyrics.get(key)
        if isinstance(value, str) and value.strip():
            return [line.strip() for line in value.splitlines() if line.strip()]
    return []


def analyze_reference(payload: dict[str, Any], ctx: JobContext) -> dict[str, Any]:
    item_id = uuid.UUID(str(payload["library_item_id"]))
    config = pipeline.analysis_config()
    cfg_hash = pipeline.config_hash(config)
    ctx.progress(2, "validating")
    with ctx.session() as db, db.begin():
        item = db.get(LibraryItem, item_id)
        if item is None or item.deleted_at is not None:
            raise PermanentJobError("Library item no longer exists")
        if item.media_asset_id is None:
            raise PermanentJobError("Library item has no audio (link-only items are not analysable)")
        media = db.get(MediaAsset, item.media_asset_id)
        if media is None or media.deleted_at is not None:
            raise PermanentJobError("Media asset missing")
        owner, sha, key, lyric_lines = (
            item.owner_id,
            media.checksum_sha256,
            media.storage_key,
            _lyric_lines(item.lyrics),
        )
        rights_warning = item.rights_status == "unknown"
        item.processing_status = "processing"
        cached = db.scalar(
            select(ReferencePitchContour)
            .join(MediaAsset, MediaAsset.id == ReferencePitchContour.media_asset_id)
            .where(
                ReferencePitchContour.owner_id == owner,
                ReferencePitchContour.config_hash == cfg_hash,
                MediaAsset.checksum_sha256 == sha,
                ReferencePitchContour.superseded_by_id.is_(None),
            )
            .order_by(ReferencePitchContour.created_at.desc())
        )
        if cached is not None and ctx.storage.exists(cached.data_storage_key):
            item.latest_analysis_id = cached.id
            item.processing_status = "ready" if cached.reliable else "unreliable"
            return {"cached": True, "analysis_id": str(cached.id), "reliable": cached.reliable}

    ctx.check_cancelled()
    with tempfile.TemporaryDirectory(prefix="zema-job-") as tmp:
        src = Path(tmp) / "input.bin"  # never trust the original filename on disk
        src.write_bytes(ctx.storage.get(key))
        if pipeline.sha256_file(src) != sha:
            raise PermanentJobError("Stored media failed its integrity check")
        ctx.progress(8, "decoding")
        try:
            analysis_audio = pipeline.decode(
                src,
                sample_rate=pipeline.ANALYSIS_SR,
                channels=1,
                max_duration_s=ctx.settings.max_audio_duration_s,
            )
            playback_audio = pipeline.decode(
                src, sample_rate=44100, channels=2, max_duration_s=ctx.settings.max_audio_duration_s
            )
        except pipeline.MediaError as exc:
            raise PermanentJobError(str(exc)) from exc
        ctx.check_cancelled()
        ctx.progress(18, "playback derivative")
        mp3 = pipeline.encode_playback_mp3(playback_audio)
        pkey = playback_key(owner, sha)
        stored_playback = ctx.storage.put(pkey, mp3, "audio/mpeg")

    y = analysis_audio.samples[0]
    result = pipeline.analyze(
        y, lyric_lines=lyric_lines, progress=ctx.progress, check_cancelled=ctx.check_cancelled
    )
    result.report["decode"] = {
        "codec": analysis_audio.codec,
        "container": analysis_audio.container,
        "source_sample_rate": analysis_audio.source_sample_rate,
        "source_channels": analysis_audio.source_channels,
        "duration_s": round(analysis_audio.duration_s, 3),
    }
    result.report["config"] = config
    if rights_warning:
        result.report["rights_warning"] = (
            "Rights status is unknown: private practice only; cannot be published."
        )

    ctx.progress(92, "saving artifacts")
    prefix = analysis_prefix(owner, sha, cfg_hash)
    melody_bytes = json.dumps(result.melody, separators=(",", ":")).encode()
    ctx.storage.put(f"{prefix}/melody.json", melody_bytes, "application/json")
    ctx.storage.put(
        f"{prefix}/waveform.json",
        json.dumps(result.waveform, separators=(",", ":")).encode(),
        "application/json",
    )
    ctx.storage.put(f"{prefix}/report.json", json.dumps(result.report).encode(), "application/json")

    with ctx.session() as db, db.begin():
        item = db.get(LibraryItem, item_id)
        if item is None:
            raise PermanentJobError("Library item deleted during processing")
        algorithm_id = db.scalar(
            select(AnalysisAlgorithm.id).where(
                AnalysisAlgorithm.key == "zema.pyin", AnalysisAlgorithm.version == "1.0.0"
            )
        )
        if algorithm_id is None:
            raise PermanentJobError("Algorithm registry not seeded (run: python -m zema_api.cli seed)")
        existing_playback = db.scalar(select(MediaAsset).where(MediaAsset.storage_key == pkey))
        if existing_playback is None:
            existing_playback = MediaAsset(
                owner_id=owner,
                kind="audio",
                storage_key=pkey,
                content_type="audio/mpeg",
                size_bytes=stored_playback.size_bytes,
                checksum_sha256=stored_playback.checksum_sha256,
                duration_s=playback_audio.duration_s,
                sample_rate=44100,
                visibility="private",
                variant="playback",
                derived_from_id=item.media_asset_id,
            )
            db.add(existing_playback)
            db.flush()
        contour = ReferencePitchContour(
            media_asset_id=item.media_asset_id,
            owner_id=owner,
            algorithm_id=algorithm_id,
            sample_rate=pipeline.ANALYSIS_SR,
            hop_length=pipeline.HOP,
            frame_count=len(result.melody["hz"]),
            data_storage_key=f"{prefix}/melody.json",
            waveform_storage_key=f"{prefix}/waveform.json",
            config_hash=cfg_hash,
            reliable=result.reliable,
            report=result.report,
            summary={
                "phrases": result.report["phrases"],
                "melody_range": result.report["melody_range"],
                "texture": result.report["texture"]["label"],
                "melody_sha256": hashlib.sha256(melody_bytes).hexdigest(),
            },
        )
        db.add(contour)
        db.flush()
        if item.latest_analysis_id and item.latest_analysis_id != contour.id:
            db.execute(
                text(
                    "UPDATE reference_pitch_contours SET superseded_by_id = :new WHERE id = :old AND superseded_by_id IS NULL"
                ),
                {"new": contour.id, "old": item.latest_analysis_id},
            )
        item.latest_analysis_id = contour.id
        item.playback_asset_id = existing_playback.id
        item.processing_status = "ready" if result.reliable else "unreliable"
        analysis_id = contour.id
    ctx.progress(100, "done")
    return {
        "cached": False,
        "analysis_id": str(analysis_id),
        "reliable": result.reliable,
        "texture": result.report["texture"]["label"],
        "phrases": result.report["phrases"],
        "duration_s": round(analysis_audio.duration_s, 2),
    }


def mark_item_failed(payload: dict[str, Any], error: str, session_factory: sessionmaker[Session]) -> None:
    item_id = payload.get("library_item_id")
    if not item_id:
        return
    with session_factory() as db:
        db.info["zema_system"] = True
        with db.begin():
            item = db.get(LibraryItem, uuid.UUID(str(item_id)))
            if item is not None:
                # Cancelled jobs fall back to 'none'; real failures are reported. Playback stays available if derived.
                item.processing_status = "none" if error == "cancelled" else "failed"
