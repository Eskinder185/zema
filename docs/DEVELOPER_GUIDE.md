# Developer guide

Read `AGENTS.md`/`CLAUDE.md` (the rules) and `ARCHITECTURE.md` first. Setup: `QUICKSTART.md`. Environment variables: `ENVIRONMENT.md`.

## Map

| Area | Path | Notes |
| --- | --- | --- |
| Web app | `apps/web` | React 19, Vite, Tailwind 4; routes in `src/app/routes.ts` (every route has `requirementIds`; the registry check cross-checks them) |
| API | `services/api/src/zema_api` | FastAPI; `routers/`, `models/`, `middleware.py` (hardening), `ratelimit.py`, `observability.py`, `privacy.py`, `auth.py`, `storage/`, `migrations/` |
| Worker | `services/worker` | analysis jobs, heartbeat (15 s), hourly retention purge |
| Audio engine | `packages/audio-engine` | TS: capture, AudioWorklet, trackers, onset/instrument detectors; Python (`py/`): reference pipeline (pYIN) |
| Music engine | `packages/music-engine` | theory, scoring, curriculum, coach rules, planner |
| UI / i18n / contracts | `packages/ui`, `packages/i18n`, `packages/contracts` | contracts are generated from the API OpenAPI schema |
| Tests | `*.test.ts` (Vitest), `services/*/tests` (pytest; `-m integration` needs PostgreSQL), `tests/e2e` (Playwright) | |

## Everyday commands

```powershell
pnpm dev                               # API + web         pnpm dev -- --worker   # + worker
pnpm typecheck; pnpm lint; pnpm test   # fast gates (lint includes ruff, registry and i18n-key checks)
pnpm test:integration                  # PostgreSQL integration tests
pnpm contracts:generate                # after any API schema change; commit generated files
pnpm build; pnpm test:e2e              # production build + Playwright (Chrome, fake microphone)
pnpm scan:secrets; pnpm audit:deps; pnpm notices:check; pnpm readiness:check
```

## Rules that bite

* **Schema changes** → new Alembic revision (never edit a released one). Run `pnpm db:migrate`, then
  `uv run --package zema-api alembic -c services/api/alembic.ini check` (no drift) and test downgrade/upgrade. User-owned tables need
  RLS (forced) with policies; the application role must be non-superuser. Look at `0002`/`0005` for the pattern.
* **Every API route** is covered by the authorisation inventory test (`test_phase5_integration.py`): a new public route must be documented
  there, a new protected one must reject anonymous requests. Add a two-user isolation test for anything user-owned.
* **Rate limits** live in `ratelimit.py` (`RULES`); costly endpoints (uploads, AI, export, deletion) must have one.
* **Logs:** use the structured logger; never log audio, tokens, lyrics or free text; use route *templates*, not raw paths.
* **Audio:** the sample clock is authoritative (never `performance.now()` for analysis time); create contexts through
  `createAudioContext()` (graceful unsupported-browser error); release streams/contexts on unmount/`pagehide`; capture disables echo
  cancellation, noise suppression and AGC. Changing an algorithm ⇒ bump its version and register it in `zema_api/seed.py`.
* **Strings:** add to both `en` and `am` locale files (`pnpm lint` fails on missing keys). Amharic is unreviewed — mark new strings for
  native review.
* **Content:** no repertoire, lyrics, tunings or Yaredic interval sets without documented rights/expert definition.
* **Features:** add/update `docs/feature-registry.json` (files, tests, limitations); `pnpm registry:check` must pass. `pnpm readiness:generate`
  regenerates the readiness table.
* **Security headers/CSP:** web side `apps/web/security-headers.mjs` (single source for the Vite plugin, preview and nginx); API side
  `middleware.py`. Adding an external origin needs a justification and a test.
* **Dependencies:** commit lockfiles; regenerate `THIRD_PARTY_NOTICES.md` (`pnpm notices:generate`); run the audits.

## Adding an API endpoint (checklist)

1. Router function with a Pydantic schema; dependency for the current user; RLS-aware session. 2. Rate-limit rule if costly.
3. Unit + integration tests including *another user cannot read or change it*. 4. `pnpm contracts:generate`. 5. Registry entry.
6. Docs: `SECURITY_ARCHITECTURE.md` if it changes a trust boundary.

## Debugging

Request ids: every response has `X-Request-ID`; logs are JSON with the same id. `GET /api/v1/admin/ops` (and the Operations page) shows
workers, queue, error rate, p95 and storage. Test fixtures: `services/api/tests/conftest.py` (`storage_env`, database reset), Playwright helpers
in `tests/e2e/helpers.ts` (`devSubject`, `grantRole`, `signedInContext`).

## Windows gotchas

Long shell commands are rejected — put scripts in files. Heredocs can mangle backslashes in Python/regex. The local PostgreSQL cluster
may stop after sleep (`pnpm db:local start`). A stale preview server on port 4273 blocks Playwright (stop it by PID).
