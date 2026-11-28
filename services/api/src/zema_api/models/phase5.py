"""Phase 5: operational tables."""

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from zema_api.models.base import Base


class WorkerHeartbeat(Base):
    """Written by each worker every few seconds so operators can see which workers are alive (system context only)."""

    __tablename__ = "worker_heartbeats"

    worker_id: Mapped[str] = mapped_column(String(120), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    info: Mapped[dict[str, Any]] = mapped_column(default=dict)
