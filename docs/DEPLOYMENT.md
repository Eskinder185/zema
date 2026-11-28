# Deployment guide

> **Nothing has been deployed, pushed or published.** No remote repository, server, domain or credentials exist. Deploying
> requires the owner's explicit authorisation. This guide describes how to do it and states what was and was not exercised.
> Docker was **not available** while this was written: the images were never built here and the Compose stack was never run.
> What *was* verified: `docker compose config` accepts both Compose files; the nginx headers are generated from the same
> source the production-preview tests assert against; the backup/restore logic passed a drill on a local PostgreSQL cluster.
> Expect first-deploy fixes — treat the first staging deployment as the real test.

## Topologies

| Option | Pieces | Use when |
| --- | --- | --- |
| **A. Single Linux server (recommended start)** | `docker-compose.prod.yml`: Caddy (HTTPS) → web (nginx) + API; PostgreSQL, Redis, worker on a private network; media on a volume | a home-lab or VPS you control |
| **B. Static web + separately hosted API** | Cloudflare Pages for the SPA; API/worker/PostgreSQL/Redis on any container host; media in Cloudflare R2 (S3 API) | you want a CDN for the app and managed storage |
| **C. + GPU worker** | `docker-compose.gpu-worker.yml` on another machine that only makes **outbound** connections to the database and queue over WireGuard/Tailscale | optional heavy models (none ship today) |

Never publish the Docker socket, a management UI, PostgreSQL or Redis to the internet. Only Caddy (80/443) listens publicly in A.

## A. Single Linux server

Prerequisites: a Linux host with Docker Engine + Compose v2, a DNS name pointing at it, ports 80/443 open.

```bash
git clone <your repository URL> /srv/zema && cd /srv/zema         # the URL is yours: none exists yet
cp infrastructure/production.env.example .env.production && chmod 600 .env.production
# edit .env.production: domain, e-mail for certificates, and random secrets (openssl rand -base64 48)
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml ps
curl -fsS https://$ZEMA_DOMAIN/api/health/ready
```

What the stack does: `migrate` runs Alembic and seeds reference data once; `api`, `worker` and `web` run **non-root, read-only
root filesystem, all capabilities dropped, `no-new-privileges`, memory/CPU limits, json-file logs with rotation, restart policy
`unless-stopped`**; PostgreSQL creates the application role as `NOSUPERUSER NOBYPASSRLS` (row-level security depends on it);
Redis uses an append-only file. `ZEMA_AUTH_DEV_ENABLED` is forced to `false` (the API refuses to start otherwise).

First administrator: sign in once through the app, then
`docker compose ... exec api python -m zema_api.cli grant-role --provider supabase --subject <your auth user id> --role admin`.

**Hosted sign-in (Supabase):** create a project, set `ZEMA_SUPABASE_URL`/`ZEMA_SUPABASE_JWKS_URL` in `.env.production` and build the
web image with `--build-arg VITE_SUPABASE_URL=… --build-arg VITE_SUPABASE_ANON_KEY=…` (the anon key is public by design; never use
the service-role key anywhere in the browser or this repository). The sign-in form (email + password) is implemented and unit-tested
with a mocked service but **has not been exercised against a live Supabase project**.

Windows host? Use WSL2 or a Linux VM for the production stack; Windows is supported for development (see `QUICKSTART.md`). Backups on
Windows: `scripts/backup.ps1`.

## B. Cloudflare Pages + separately hosted API

1. Host the API/worker/PostgreSQL/Redis on any container host using the images and the environment in `ENVIRONMENT.md`
   (`infrastructure/api-hosting/README.md`). Put the API behind HTTPS (for example Caddy or the platform's TLS) on its own origin,
   `https://api.example.org`. Set `ZEMA_CORS_ORIGINS='["https://app.example.org"]'` (exact origin, never `*`).
2. Storage: create a **private** R2 bucket; set `ZEMA_STORAGE_BACKEND=s3`, `ZEMA_S3_BUCKET`, `ZEMA_S3_ENDPOINT_URL`
   (`https://<account>.r2.cloudflarestorage.com`), access key id and secret (scoped to that bucket). The API serves media through
   short-lived signed URLs; the bucket must have no public access. (The S3 adapter was **not tested against a real bucket**.)
3. Web: build with `VITE_API_BASE_URL=https://api.example.org` (the build emits `_headers` with the matching CSP). Deploy `apps/web/dist`
   to Cloudflare Pages (`infrastructure/cloudflare/README.md`). Pages serves `_headers` automatically.
4. Authentication: Supabase as above. Confirm `ZEMA_ENV=production`, `ZEMA_AUTH_DEV_ENABLED=false`.

## C. Optional NVIDIA GPU worker

On the GPU machine (NVIDIA Container Toolkit installed): create `.env.gpu-worker` with the private-network `ZEMA_DATABASE_URL`/
`ZEMA_REDIS_URL`, the shared secrets and S3 credentials, then
`docker compose --env-file .env.gpu-worker -f docker-compose.gpu-worker.yml up -d --build`. Requirements: PostgreSQL and Redis
reachable **only** on the VPN address; the GPU host needs no inbound access; media must be in object storage (the host cannot
share the API's local volume). No GPU model ships today (separation is blocked by licence/necessity), so this profile is untested.

## Release procedure

1. CI green for the commit (`docs/CI_CD.md`). 2. Maintainer runs *Release images* (publishes `ghcr.io/<owner>/<repo>/{api,worker,web}:<version>`).
3. Maintainer runs *Deploy* (staging first) — it needs the environment's approval. 4. Smoke test: readiness, sign-in, an import and
its analysis, a microphone check on Chrome/Firefox and a phone. 5. Promote to production the same way.
Rollback: `ZEMA_VERSION=<previous> ./scripts/rollback.sh <previous>`; migrations are backward compatible for one release
(expand → migrate → contract); restore a backup only deliberately (`runbooks/BACKUP_RESTORE.md`).

## Operating

Logs `docker compose ... logs -f api worker` (JSON, with request ids); status page `/operations` (administrators); backups
`runbooks/BACKUP_RESTORE.md`; incidents `runbooks/INCIDENT_RESPONSE.md`; upgrades `git pull` → `deploy.sh`. Capacity: one worker
analyses a 60 s recording in ≈ 6 s (≈ 10× real time on the development machine); scale workers with `docker compose up -d --scale worker=N`
(each joins the same Redis consumer group). The API rate limiter is per process — keep one API replica or add an edge limiter.
