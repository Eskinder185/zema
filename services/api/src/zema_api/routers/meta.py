from typing import Annotated, get_args

from fastapi import APIRouter, Depends

from zema_api import __version__
from zema_api.config import NON_PRODUCTION, Settings, get_settings
from zema_api.schemas import AuthMeta, JobType, MetaResponse

router = APIRouter(prefix="/api/v1", tags=["meta"])


@router.get("/meta", response_model=MetaResponse)
def meta(settings: Annotated[Settings, Depends(get_settings)]) -> MetaResponse:
    return MetaResponse(
        name="ZEMA",
        version=__version__,
        environment=settings.env,
        auth=AuthMeta(
            dev_enabled=settings.auth_dev_enabled and settings.env in NON_PRODUCTION,
            supabase_configured=settings.supabase_configured,
        ),
        storage_backend=settings.storage_backend,
        job_types=list(get_args(JobType)),
    )
