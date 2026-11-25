"""Append-only audit events. Never record secrets, raw audio or free-text personal data."""

import uuid
from typing import Any
from typing import cast as _cast

from sqlalchemy import Table, insert
from sqlalchemy.orm import Session

from zema_api.models import AuditEvent


def record_audit(
    db: Session,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: str | None,
    metadata: dict[str, Any] | None = None,
) -> None:
    # Core INSERT without RETURNING: users may append audit rows but RLS forbids reading them back.
    db.execute(
        insert(_cast(Table, AuditEvent.__table__)).values(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            metadata=metadata or {},
        )
    )
