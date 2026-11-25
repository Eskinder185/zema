from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from zema_api.auth import DbSession
from zema_api.models import Academy
from zema_api.schemas import AcademyRead

router = APIRouter(prefix="/api/v1/academies", tags=["catalog"])


@router.get("", response_model=list[AcademyRead])
def list_academies(db: DbSession) -> list[Academy]:
    try:
        return list(db.scalars(select(Academy).order_by(Academy.sort_order)))
    except OperationalError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database unavailable") from exc


@router.get("/{academy_id}", response_model=AcademyRead)
def get_academy(academy_id: str, db: DbSession) -> Academy:
    academy = db.get(Academy, academy_id)
    if academy is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Academy not found")
    return academy
