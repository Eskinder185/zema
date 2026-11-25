"""Streaming upload handling: size limit, magic-byte sniffing, hashing, filename sanitising."""

import hashlib
import os
import re
import tempfile
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from zema_audio.pipeline import ACCEPTED_FORMATS, sniff_format

CHUNK = 1 << 20


@dataclass
class SpooledUpload:
    path: Path
    size: int
    sha256: str
    fmt: str
    filename: str


def sanitize_filename(name: str | None) -> str:
    """Keep only the basename; drop control/path characters; keep Unicode letters (Ethiopic titles)."""
    base = os.path.basename((name or "").replace("\\", "/")) or "upload"
    base = unicodedata.normalize("NFC", base)
    base = re.sub(r"[\x00-\x1f\x7f<>:\"/\\|?*]", "_", base).strip(" .") or "upload"
    return base[:200]


async def spool_upload(file: UploadFile, max_bytes: int, tmp_dir: Path | None = None) -> SpooledUpload:
    fd, raw = tempfile.mkstemp(prefix="zema-upload-", dir=tmp_dir)
    path = Path(raw)
    digest = hashlib.sha256()
    size = 0
    head = b""
    try:
        with os.fdopen(fd, "wb") as out:
            while chunk := await file.read(CHUNK):
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(
                        status.HTTP_413_CONTENT_TOO_LARGE, detail=f"File exceeds {max_bytes // (1 << 20)} MB"
                    )
                if len(head) < 16:
                    head += chunk[: 16 - len(head)]
                digest.update(chunk)
                out.write(chunk)
        if size == 0:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Empty file")
        fmt = sniff_format(head)
        if fmt not in ACCEPTED_FORMATS:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported or unrecognised audio format (accepted: WAV, MP3, M4A, FLAC, OGG, WebM)",
            )
        return SpooledUpload(
            path=path,
            size=size,
            sha256=digest.hexdigest(),
            fmt=fmt,
            filename=sanitize_filename(file.filename),
        )
    except BaseException:
        path.unlink(missing_ok=True)  # noqa: ASYNC240 — tiny local cleanup on the error path
        raise
