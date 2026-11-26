"""Optional AI provider settings and proxy. Deterministic coaching never depends on any of this.

* Keys are encrypted at rest (Fernet), written once, and never returned or logged.
* Endpoints are validated server-side (SSRF): see zema_api.ai.client.
* The server only forwards prompts the browser built from measured findings; model output is untrusted and
  reduced to plain text before it is returned.
"""

from typing import Annotated, Literal

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete

from zema_api.ai.client import EndpointRejected, ProviderError, chat, list_models, parse_endpoint
from zema_api.audit import record_audit
from zema_api.auth import CurrentUser, DbSession
from zema_api.config import Settings, get_settings
from zema_api.models import AiProviderConfig

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])
SettingsDep = Annotated[Settings, Depends(get_settings)]


class ConfigWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["openai-compatible", "custom"]
    base_url: str = Field(min_length=8, max_length=500)
    model: str | None = Field(default=None, max_length=200)
    #: Write-only. Omit to keep the stored key; send "" to remove it.
    api_key: str | None = Field(default=None, max_length=500, repr=False)


class ConfigRead(BaseModel):
    configured: bool
    kind: str | None = None
    base_url: str | None = None
    model: str | None = None
    has_key: bool = False
    key_hint: str | None = None


class CompleteBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    system: str = Field(min_length=1, max_length=2000)
    user: str = Field(min_length=1, max_length=4000)
    #: The caller attests the user has consented to sharing exactly this content (also enforced in the UI).
    consent_confirmed: Literal[True]


def _fernet(settings: Settings) -> Fernet:
    return Fernet(settings.ai_fernet_key())


def _read(cfg: AiProviderConfig | None) -> ConfigRead:
    if cfg is None:
        return ConfigRead(configured=False)
    return ConfigRead(
        configured=True,
        kind=cfg.kind,
        base_url=cfg.base_url,
        model=cfg.model,
        has_key=cfg.encrypted_key is not None,
        key_hint=cfg.key_hint,
    )


def _reject(exc: Exception) -> HTTPException:
    code = (
        status.HTTP_422_UNPROCESSABLE_CONTENT
        if isinstance(exc, EndpointRejected)
        else status.HTTP_502_BAD_GATEWAY
    )
    return HTTPException(code, detail=str(exc))


def _key(cfg: AiProviderConfig, settings: Settings) -> str | None:
    if cfg.encrypted_key is None:
        return None
    try:
        return _fernet(settings).decrypt(cfg.encrypted_key).decode()
    except InvalidToken as exc:
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="The stored key can no longer be decrypted; enter it again"
        ) from exc


@router.get("/config", response_model=ConfigRead)
def read_config(user: CurrentUser, db: DbSession) -> ConfigRead:
    return _read(db.get(AiProviderConfig, user.id))


@router.put("/config", response_model=ConfigRead)
def write_config(body: ConfigWrite, user: CurrentUser, db: DbSession, settings: SettingsDep) -> ConfigRead:
    try:
        endpoint = parse_endpoint(body.base_url, settings)
    except EndpointRejected as exc:
        raise _reject(exc) from exc
    cfg = db.get(AiProviderConfig, user.id)
    if cfg is None:
        cfg = AiProviderConfig(user_id=user.id, kind=body.kind, base_url=body.base_url)
        db.add(cfg)
    cfg.kind = body.kind
    cfg.base_url = f"{endpoint.scheme}://{endpoint.host}:{endpoint.port}{endpoint.base_path}"
    cfg.model = body.model
    if body.api_key is not None:
        if body.api_key == "":
            cfg.encrypted_key, cfg.key_hint = None, None
        else:
            cfg.encrypted_key = _fernet(settings).encrypt(body.api_key.encode())
            cfg.key_hint = body.api_key[-4:] if len(body.api_key) >= 8 else None
    record_audit(
        db,
        actor_id=user.id,
        action="ai.config.write",
        entity_type="user",
        entity_id=str(user.id),
        metadata={"kind": body.kind, "key_changed": body.api_key is not None},
    )
    db.commit()
    return _read(cfg)


@router.delete("/config", status_code=status.HTTP_204_NO_CONTENT)
def delete_config(user: CurrentUser, db: DbSession) -> None:
    db.execute(delete(AiProviderConfig).where(AiProviderConfig.user_id == user.id))
    record_audit(db, actor_id=user.id, action="ai.config.delete", entity_type="user", entity_id=str(user.id))
    db.commit()


def _require(db: DbSession, user: CurrentUser) -> AiProviderConfig:
    cfg = db.get(AiProviderConfig, user.id)
    if cfg is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="No AI provider is configured; ZEMA works fully without one"
        )
    return cfg


@router.get("/models")
def models(user: CurrentUser, db: DbSession, settings: SettingsDep) -> dict[str, list[str]]:
    cfg = _require(db, user)
    try:
        return {"models": list_models(settings, parse_endpoint(cfg.base_url, settings), _key(cfg, settings))}
    except (EndpointRejected, ProviderError) as exc:
        raise _reject(exc) from exc


@router.post("/test")
def test_connection(user: CurrentUser, db: DbSession, settings: SettingsDep) -> dict[str, object]:
    cfg = _require(db, user)
    if not cfg.model:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Select a model first")
    try:
        text, latency = chat(
            settings,
            parse_endpoint(cfg.base_url, settings),
            _key(cfg, settings),
            cfg.model,
            "Reply with the single word OK.",
            "Connection test.",
            max_tokens=8,
        )
    except (EndpointRejected, ProviderError) as exc:
        raise _reject(exc) from exc
    return {"ok": True, "latency_ms": latency, "model": cfg.model, "reply_chars": len(text)}


@router.post("/complete")
def complete(body: CompleteBody, user: CurrentUser, db: DbSession, settings: SettingsDep) -> dict[str, str]:
    """Explains already-measured findings. The reply is plain text only; it is advice wording, never data."""
    cfg = _require(db, user)
    if not cfg.model:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Select a model first")
    try:
        text, _ = chat(
            settings,
            parse_endpoint(cfg.base_url, settings),
            _key(cfg, settings),
            cfg.model,
            body.system,
            body.user,
        )
    except (EndpointRejected, ProviderError) as exc:
        raise _reject(exc) from exc
    # Never log prompts or replies: they can contain practice details. Only the fact of the call is audited.
    record_audit(
        db,
        actor_id=user.id,
        action="ai.complete",
        entity_type="user",
        entity_id=str(user.id),
        metadata={"prompt_chars": len(body.user)},
    )
    db.commit()
    return {"text": text, "notice": "AI-generated wording. Measured results are unchanged."}
