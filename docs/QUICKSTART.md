# Quick start (development, Windows and Linux/macOS)

Prerequisites: **Node ≥ 22.12**, **pnpm ≥ 10** (`corepack enable`), **uv** (Python 3.13 is installed by uv), and PostgreSQL 15+
(your own, or the private cluster that `pnpm db:local` creates — no Docker required). Chrome for the end-to-end tests.

## 1. Install

PowerShell (Windows):

```powershell
git clone <your repository URL> zema; cd zema      # or open the existing checkout
pnpm bootstrap                                      # checks tools, creates .env, installs JS + Python dependencies
```

bash (Linux/macOS): the same commands; `./scripts/bootstrap.sh` is the shell equivalent.

## 2. Database

```powershell
pnpm db:local init          # private PostgreSQL in .data/ on port 54329 (no Docker, no admin rights)
pnpm db:local start         # use this after a reboot; `status` / `stop` / `reset` also exist
```

`init` prints the connection URLs. Put the application URL in `.env` (`ZEMA_DATABASE_URL=postgresql+psycopg://zema_app:…@127.0.0.1:54329/zema`).
The application role is deliberately **not** a superuser (row-level security depends on it). With Docker instead: `pnpm docker:up`.

```powershell
pnpm db:migrate; pnpm db:seed
```

## 3. Run

```powershell
pnpm dev                    # API on http://127.0.0.1:8000, web on http://localhost:5173 (add `-- --worker` to run the background worker)
```

Open http://localhost:5173. In development there is a *development identity* on the Account page (type any name) — it works only when
`ZEMA_ENV=development`/`test`. Grant yourself roles (to see instructor, content and operations pages):

```powershell
uv run --package zema-api python -m zema_api.cli grant-role --subject <your-dev-name> --role admin
```

The worker handles imports and re-analysis jobs. With no Redis the jobs go through the PostgreSQL queue; run `pnpm dev -- --worker`.

## 4. Verify the install

```powershell
pnpm typecheck; pnpm lint; pnpm test                # no services needed
pnpm test:integration                               # needs ZEMA_TEST_DATABASE_URL (a scratch database; it is reset by the tests)
pnpm exec playwright install chrome                 # first time only
pnpm test:e2e                                       # builds, serves a production preview, drives real Chrome with a fake microphone
```

## 5. Production-like preview (headers, offline cache)

```powershell
pnpm build; pnpm --filter @zema/web preview         # serves apps/web/dist with the real CSP and security headers
```

## Linux/macOS notes

Use `pnpm db:local` the same way, or `docker compose up -d postgres redis`. Replace `;` with `&&`. For production see `DEPLOYMENT.md`.

Problems? See `TROUBLESHOOTING.md`.
