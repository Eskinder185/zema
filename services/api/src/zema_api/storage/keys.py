"""Storage key layout (all private; user content is namespaced by owner id)."""

import uuid

FORMAT_EXT = {"wav": "wav", "mp3": "mp3", "flac": "flac", "ogg": "ogg", "m4a": "m4a", "webm": "webm"}
FORMAT_MIME = {
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "flac": "audio/flac",
    "ogg": "audio/ogg",
    "m4a": "audio/mp4",
    "webm": "audio/webm",
}


def original_key(owner: uuid.UUID, sha256: str, fmt: str) -> str:
    return f"users/{owner}/media/{sha256}/original.{FORMAT_EXT[fmt]}"


def playback_key(owner: uuid.UUID, sha256: str) -> str:
    return f"users/{owner}/media/{sha256}/playback.mp3"


def analysis_prefix(owner: uuid.UUID, sha256: str, config_hash: str) -> str:
    return f"users/{owner}/analyses/{sha256}/{config_hash}"
