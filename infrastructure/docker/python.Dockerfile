# syntax=docker/dockerfile:1.7
# Shared image for the API and worker (Linux production). Build from the repo root:
#   docker build -f infrastructure/docker/python.Dockerfile --target api -t zema-api .
FROM python:3.13-slim-bookworm AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH"
# ffmpeg + libsndfile for audio decoding in the worker.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /usr/local/bin/uv
WORKDIR /app

FROM base AS deps
COPY pyproject.toml uv.lock .python-version ./
COPY services/api/pyproject.toml services/api/pyproject.toml
COPY services/worker/pyproject.toml services/worker/pyproject.toml
COPY packages/audio-engine/pyproject.toml packages/audio-engine/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-workspace --all-packages

FROM deps AS app
COPY services/api services/api
COPY services/worker services/worker
COPY packages/audio-engine packages/audio-engine
COPY content/catalog content/catalog
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --all-packages --all-extras
RUN useradd --create-home --uid 10001 zema && mkdir -p /app/.storage && chown zema /app/.storage
USER zema
ENV ZEMA_CONTENT_DIR=/app/content ZEMA_STORAGE_LOCAL_ROOT=/app/.storage

FROM app AS api
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health').status==200 else 1)"
CMD ["uvicorn", "zema_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]

FROM app AS worker
CMD ["python", "-m", "zema_worker"]
