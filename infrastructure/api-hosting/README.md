# Hosting the Python API and worker

The API (`target: api`) and worker (`target: worker`) are built from
`infrastructure/docker/python.Dockerfile` and run on any container host
(Fly.io, Render, Railway, Google Cloud Run + a worker VM, a Kubernetes cluster…).

Requirements per environment (staging, production):

1. **PostgreSQL 15+** with a dedicated non-superuser role without BYPASSRLS
   (RLS depends on it — see `infrastructure/postgres/init-app-role.sql`).
2. **Redis 7+** with AOF persistence (job queue durability).
3. **Object storage**: Cloudflare R2 (or any S3-compatible bucket).
4. Secrets from the platform's secret manager — never baked into images.
5. Release step: `alembic -c services/api/alembic.ini upgrade head` then
   `python -m zema_api.cli seed`, before rolling out new API/worker containers.
6. Health checks: liveness `GET /api/health`; readiness `GET /api/health/ready`
   (HTTP 503 until DB + Redis are reachable and migrations are at head).
7. `ZEMA_ENV=staging|production`, `ZEMA_AUTH_DEV_ENABLED=false` (the API refuses
   to start otherwise), Supabase JWKS URL configured, CORS restricted to the
   Pages domain.

The worker scales horizontally: each replica joins the same Redis consumer
group; stalled messages are reclaimed after `ZEMA_JOB_VISIBILITY_TIMEOUT_S`.
