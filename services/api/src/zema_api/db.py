"""Database engine, sessions and row-level-security context.

RLS model (DATA_MODEL.md §6): policies read two transaction-local settings,
``zema.user_id`` and ``zema.system``. They are applied at the start of every
transaction from ``session.info`` so the context survives commits.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any
from uuid import UUID

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from zema_api.config import get_settings


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    connect_args = (
        {"connect_timeout": settings.database_connect_timeout_s} if "psycopg" in settings.database_url else {}
    )
    return create_engine(
        settings.database_url, pool_pre_ping=True, pool_size=5, max_overflow=10, connect_args=connect_args
    )


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


@event.listens_for(Session, "after_begin")
def _apply_rls_context(session: Session, _transaction: Any, connection: Any) -> None:
    if connection.dialect.name != "postgresql":
        return
    user_id = session.info.get("zema_user_id")
    system = bool(session.info.get("zema_system"))
    connection.execute(
        text("SELECT set_config('zema.user_id', :uid, true), set_config('zema.system', :sys, true)"),
        {"uid": str(user_id) if user_id else "", "sys": "on" if system else "off"},
    )


def set_user_context(session: Session, user_id: UUID | None) -> None:
    """Scope subsequent queries to ``user_id`` (applied immediately and on each new transaction)."""
    session.info["zema_user_id"] = user_id
    session.info["zema_system"] = False
    if session.in_transaction() and session.get_bind().dialect.name == "postgresql":
        session.execute(
            text("SELECT set_config('zema.user_id', :uid, true), set_config('zema.system', 'off', true)"),
            {"uid": str(user_id) if user_id else ""},
        )


@contextmanager
def system_session() -> Iterator[Session]:
    """Session that bypasses user RLS — for the worker, seeding and identity provisioning only."""
    session = get_sessionmaker()()
    session.info["zema_system"] = True
    try:
        yield session
    finally:
        session.close()


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request, anonymous RLS context by default."""
    session = get_sessionmaker()()
    try:
        yield session
    finally:
        session.close()
