"""Authentication.

Two providers:
 * ``supabase`` — hosted accounts. Verifies Supabase-issued JWTs (HS256 shared
   secret or asymmetric keys via JWKS), audience and issuer.
 * ``dev`` — isolated local development identity via ``X-Zema-Dev-User``.
   Only honoured when ZEMA_ENV is development/test AND ZEMA_AUTH_DEV_ENABLED is
   true; the settings validator refuses to start staging/production with it.
"""

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from typing import Annotated, Literal

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from zema_api.config import NON_PRODUCTION, Settings, get_settings
from zema_api.db import get_db, set_user_context
from zema_api.models import Profile, User, UserPreferences

DEV_SUBJECT_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")


@dataclass(frozen=True)
class Principal:
    provider: Literal["supabase", "dev"]
    subject: str
    email: str | None = None
    display_name: str | None = None


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"})


@lru_cache(maxsize=4)
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600)


def verify_supabase_token(token: str, settings: Settings) -> Principal:
    if not settings.supabase_configured:
        raise _unauthorized("Hosted authentication is not configured")
    try:
        if settings.supabase_jwks_url:
            key = _jwks_client(settings.supabase_jwks_url).get_signing_key_from_jwt(token).key
            algorithms = ["RS256", "ES256"]
        else:
            assert settings.supabase_jwt_secret is not None
            key = settings.supabase_jwt_secret.get_secret_value()
            algorithms = ["HS256"]
        claims = jwt.decode(
            token,
            key=key,
            algorithms=algorithms,
            audience=settings.supabase_audience,
            issuer=settings.supabase_issuer,
            options={"require": ["exp", "sub", "aud"]},
            leeway=30,
        )
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid or expired token") from exc
    meta = claims.get("user_metadata") or {}
    return Principal(
        provider="supabase",
        subject=str(claims["sub"]),
        email=claims.get("email"),
        display_name=meta.get("full_name") or meta.get("name"),
    )


def get_principal(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
    x_zema_dev_user: Annotated[str | None, Header()] = None,
    x_zema_dev_name: Annotated[str | None, Header()] = None,
) -> Principal | None:
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise _unauthorized("Malformed Authorization header")
        return verify_supabase_token(token, settings)
    if x_zema_dev_user is not None:
        if not (settings.auth_dev_enabled and settings.env in NON_PRODUCTION):
            raise _unauthorized("Development authentication is disabled")
        if not DEV_SUBJECT_RE.match(x_zema_dev_user):
            raise _unauthorized("Invalid development subject")
        name = (x_zema_dev_name or "Local Developer")[:120]
        return Principal(provider="dev", subject=x_zema_dev_user, display_name=name)
    return None


def require_principal(principal: Annotated[Principal | None, Depends(get_principal)]) -> Principal:
    if principal is None:
        raise _unauthorized("Authentication required")
    return principal


def provision_user(db: Session, principal: Principal) -> User:
    """Find or create the user row for ``principal``; safe if two requests provision one new user at once."""
    try:
        return _provision_once(db, principal)
    except IntegrityError:
        # A concurrent request created the same user first (its transaction committed): look it up again.
        return _provision_once(db, principal)


def _provision_once(db: Session, principal: Principal) -> User:
    """Find or create the user row for ``principal`` (system context; user rows are RLS protected)."""
    previous = (db.info.get("zema_user_id"), db.info.get("zema_system"))
    if db.in_transaction():
        db.commit()  # the system context is applied when the next transaction begins
    db.info["zema_system"] = True
    try:
        with db.begin():
            user = db.scalar(
                select(User).where(
                    User.auth_provider == principal.provider, User.external_subject == principal.subject
                )
            )
            now = datetime.now(UTC)
            if user is None:
                user = User(
                    auth_provider=principal.provider,
                    external_subject=principal.subject,
                    email=principal.email,
                )
                db.add(user)
                db.flush()
                db.add(Profile(user_id=user.id, display_name=principal.display_name, goals=[]))
                db.add(UserPreferences(user_id=user.id))
            user.last_seen_at = now
            if principal.email and user.email != principal.email:
                user.email = principal.email
    finally:
        db.info["zema_user_id"], db.info["zema_system"] = previous
    return user


def get_current_user(
    principal: Annotated[Principal, Depends(require_principal)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    user = provision_user(db, principal)
    if user.deleted_at is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Account deleted")
    set_user_context(db, user.id)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[Session, Depends(get_db)]
