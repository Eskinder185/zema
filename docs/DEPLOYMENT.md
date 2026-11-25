# Deployment

> Nothing is deployed in Phase 1. Deploying, publishing or pushing requires
> explicit authorisation from the project owner.

## Topology

| Piece | Target | Notes |
| --- | --- | --- |
| Web SPA | Cloudflare Pages | static only — see `infrastructure/cloudflare/README.md` |
| API | container host (Linux) | `infrastructure/docker/python.Dockerfile` target `api` |
| Worker | container host (Linux) | same image, target `worker`; scale horizontally |
| Database | managed PostgreSQL 15+ | non-superuser app role (RLS) |
| Queue | managed Redis 7+ (AOF) | Streams consumer group |
| Media | Cloudflare R2 (S3 API) | private bucket, presigned URLs |
| Auth | Supabase Auth | API verifies JWTs via JWKS |

## Environments

`development` (local), `test` (CI), `staging`, `production`. Each staging/
production environment has its own database, Redis, bucket, Supabase project
and secrets. `ZEMA_ENV` drives guards: dev auth, wildcard CORS and default
credentials are rejected outside development/test.

## Release procedure (staging → production)

1. CI green on the release commit (all jobs).
2. Build and push images tagged with the commit SHA.
3. Run migrations: `alembic -c services/api/alembic.ini upgrade head`, then
   `python -m zema_api.cli seed`.
4. Roll out API, then worker; wait for `/api/health/ready` = 200.
5. Build the SPA with `VITE_API_BASE_URL` and deploy to Pages.
6. Smoke test: health, sign-in, audio setup page on Chrome and Safari.
7. Record the release in `CHECKPOINT.md`.

Rollback: redeploy previous images and Pages deployment. Migrations must be
backwards compatible for one release (expand → migrate → contract).

## Local production-like run

```bash
pnpm docker:up       # postgres, redis, migrate (+seed), api, worker
pnpm build && pnpm --filter @zema/web preview   # SPA on :4173 proxied to :8000
```

## Secrets

Configure via the host's secret manager: `ZEMA_DATABASE_URL`, `ZEMA_REDIS_URL`,
`ZEMA_SUPABASE_URL`, `ZEMA_SUPABASE_JWKS_URL` (or `ZEMA_SUPABASE_JWT_SECRET`),
`ZEMA_S3_*`. Never commit them or bake them into images.
