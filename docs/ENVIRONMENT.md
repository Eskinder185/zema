# Environment variable reference

All API and worker settings are `ZEMA_*` environment variables read by `services/api/src/zema_api/config.py` (a `.env` file at
the repository root is read in development). Secrets are never committed: use `.env` locally (git-ignored) and the platform's
secret manager in staging/production (`infrastructure/production.env.example` is the template for the Compose deployment).

**Guards enforced at start-up** (the process refuses to start otherwise): dev authentication
(`ZEMA_AUTH_DEV_ENABLED`) and `ZEMA_AI_ALLOW_PRIVATE_ENDPOINTS` must be false outside `development`/`test`; staging and
production require `ZEMA_MEDIA_SIGNING_KEY` and `ZEMA_AI_SECRET_KEY`; production refuses wildcard CORS and the default
development database credentials; Redis queue requires `ZEMA_REDIS_URL`; S3 storage requires `ZEMA_S3_BUCKET`.

## API and worker

| Variable | Default | Secret | Notes |
| --- | --- | --- | --- |
| `ZEMA_ENV` | `development` |  |  |
| `ZEMA_DATABASE_URL` | `postgresql+psycopg://zema:zema@localhost:5432/zema` |  |  |
| `ZEMA_DATABASE_CONNECT_TIMEOUT_S` | `5` |  | Bounds connection attempts so health checks fail fast instead of hanging. |
| `ZEMA_REDIS_URL` | `redis://localhost:6379/0` |  |  |
| `ZEMA_CORS_ORIGINS` | `(list)` |  |  |
| `ZEMA_AUTH_DEV_ENABLED` | `False` |  | Authentication ----------------------------------------------------- Local development identity via X-Zema-Dev-User. Refused outside development/test. |
| `ZEMA_SUPABASE_URL` | `unset` |  |  |
| `ZEMA_SUPABASE_JWT_SECRET` | `unset` | secret |  |
| `ZEMA_SUPABASE_JWKS_URL` | `unset` |  |  |
| `ZEMA_SUPABASE_AUDIENCE` | `authenticated` |  |  |
| `ZEMA_STORAGE_BACKEND` | `local` |  | Storage ------------------------------------------------------------ |
| `ZEMA_STORAGE_LOCAL_ROOT` | `.storage` |  |  |
| `ZEMA_S3_BUCKET` | `unset` |  |  |
| `ZEMA_S3_ENDPOINT_URL` | `unset` |  |  |
| `ZEMA_S3_REGION` | `auto` |  |  |
| `ZEMA_S3_ACCESS_KEY_ID` | `unset` | secret |  |
| `ZEMA_S3_SECRET_ACCESS_KEY` | `unset` | secret |  |
| `ZEMA_MAX_UPLOAD_MB` | `50` |  | Uploads ------------------------------------------------------------ |
| `ZEMA_MAX_AUDIO_DURATION_S` | `900` |  |  |
| `ZEMA_MEDIA_SIGNING_KEY` | `unset` | secret | HMAC key for short-lived signed media URLs. Required outside development/test. |
| `ZEMA_MEDIA_URL_TTL_S` | `900` |  |  |
| `ZEMA_AI_SECRET_KEY` | `unset` | secret | Optional AI provider proxy ---------------------------------------- Encrypts stored provider API keys (Fernet key derived from this secret). Required outside development/test. |
| `ZEMA_AI_ALLOW_PRIVATE_ENDPOINTS` | `False` |  | Allow server-side calls to private/loopback addresses (development with a local model only). |
| `ZEMA_AI_REQUEST_TIMEOUT_S` | `30.0` |  |  |
| `ZEMA_AI_MAX_RESPONSE_BYTES` | `200000` |  |  |
| `ZEMA_RATE_LIMIT_ENABLED` | `True` |  | Hardening and observability --------------------------------------- Per-principal, cost-based request limits (in-process: one API replica, or add an edge limiter). |
| `ZEMA_TRUSTED_PROXY` | `False` |  | Trust X-Forwarded-For for the client address (ONLY when a reverse proxy you control sets it). |
| `ZEMA_MAX_JSON_BODY_KB` | `1024` |  | JSON bodies above this size are refused with 413 (uploads use their own streaming limit). |
| `ZEMA_LOG_FORMAT` | `json` |  |  |
| `ZEMA_LOG_LEVEL` | `INFO` |  |  |
| `ZEMA_QUEUE_BACKEND` | `postgres` |  | Jobs --------------------------------------------------------------- "postgres" (SKIP LOCKED polling; no extra service) or "redis" (Streams consumer group). |
| `ZEMA_JOB_ISOLATION` | `True` |  | Run each job in a separate process with a timeout (recommended; disable only in tests). |
| `ZEMA_JOB_TIMEOUT_S` | `900` |  |  |
| `ZEMA_WORKER_CONCURRENCY` | `1` |  |  |
| `ZEMA_WORKER_DEVICE` | `cpu` |  | Device for optional neural providers (none ship by default): cpu | cuda. |
| `ZEMA_JOB_STREAM` | `zema:jobs` |  |  |
| `ZEMA_JOB_GROUP` | `zema-workers` |  |  |
| `ZEMA_JOB_MAX_ATTEMPTS` | `3` |  |  |
| `ZEMA_JOB_VISIBILITY_TIMEOUT_S` | `300` |  |  |
| `ZEMA_CONTENT_DIR` | `unset` |  |  |

(The table is generated from the settings model; the "Notes" column shows the comment next to each field in `config.py`.)

## Web application (build time)

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | empty | Origin of a separately hosted API (for example `https://api.example.org`). Empty = same origin (reverse proxy). Also added to the Content-Security-Policy `connect-src`/`media-src`. |
| `ZEMA_WEB_PORT` | `5173` | Dev server port. |
| `ZEMA_API_PROXY_TARGET` | `http://127.0.0.1:8000` | Where the dev and preview servers proxy `/api`. |

## Tests and tooling

| Variable | Default | Notes |
| --- | --- | --- |
| `ZEMA_TEST_DATABASE_URL` | unset | Disposable PostgreSQL database owned by a **non-superuser** role; required by `pnpm test:integration`. |
| `ZEMA_E2E_WEB_PORT` | `5273` | Port for the dev build used by Playwright (a guard refuses to run if the page is not ZEMA). |
| `ZEMA_E2E_PREVIEW_PORT` | `4273` | Port for the production build (`vite preview`) used by PWA/CSP tests. |
| `ZEMA_BROWSER_MATRIX` | unset | `1` adds Firefox and WebKit Playwright projects. |
| `ZEMA_LOCAL_PG_PORT` | `54329` | Port of the cluster managed by `pnpm db:local`. |
| `PG_BIN` | auto-detected | Directory with the PostgreSQL binaries for `pnpm db:local` and the backup drill. |

## Compose deployment (`infrastructure/production.env.example`)

`ZEMA_DOMAIN`, `ZEMA_ACME_EMAIL` (HTTPS certificates), `ZEMA_DB_SUPERUSER_PASSWORD` and `ZEMA_DB_PASSWORD` (database),
`ZEMA_REGISTRY`/`ZEMA_VERSION` (image names and tag) plus the API variables above. `ZEMA_AUTH_DEV_ENABLED` is forced to `false`.
