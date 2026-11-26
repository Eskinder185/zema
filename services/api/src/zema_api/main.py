"""FastAPI application factory."""

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from zema_api import __version__
from zema_api.config import get_settings
from zema_api.routers import (
    academies,
    admin,
    ai,
    analyses,
    content,
    health,
    jobs,
    library,
    me,
    media,
    meta,
    practice,
    sharing,
    studio,
)

logger = logging.getLogger("zema.api")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ZEMA API",
        version=__version__,
        description="ZEMA (ዜማ) Ethiopian Orthodox music education platform API.",
        docs_url="/api/docs" if settings.env != "production" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Zema-Dev-User", "X-Zema-Dev-Name"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
        response: Response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    routers = (health, meta, academies, me, jobs, library, media, analyses, practice)
    for module in (*routers, content, sharing, studio, ai, admin):
        app.include_router(module.router)
    app.include_router(health.status_router)
    if settings.auth_dev_enabled:
        logger.warning("Development authentication is ENABLED (environment=%s)", settings.env)
    return app


app = create_app()
