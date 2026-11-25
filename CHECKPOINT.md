# Checkpoint — Phase 1 (Foundation)

**Date:** 2026-11-25 · **Environment:** Windows 11 Home (10.0.22631), Node
22.18.0, pnpm 10.15.1, Python 3.13.18 (uv 0.13.6), PostgreSQL 17.9 binaries,
Google Chrome (installed) · **Git:** new repository in `zema/`, nothing
committed yet.

**Phase 1 status: complete except two items blocked by the environment**
(Docker stack run, physical-microphone/Safari manual checks). Not production
ready — see limitations.

## 1. Verified results (actual runs)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript types (7 packages) | `pnpm typecheck` | ✅ pass |
| Python types | `uv run mypy` (strict) | ✅ no issues in 33 source files |
| ESLint (+ jsx-a11y, react-hooks) | `pnpm lint` | ✅ 0 errors, 0 warnings |
| ruff lint + format | `pnpm lint` | ✅ all checks passed; 49 files formatted |
| Feature registry | `pnpm registry:check` | ✅ 58 requirements (36 implemented, 8 partial, 14 pending), 23 routes cross-checked |
| TS unit/component tests | `pnpm test:web` | ✅ 106 passed (6 files) |
| Python unit tests | `pnpm test:py` | ✅ 36 passed |
| Integration (PostgreSQL 17, non-superuser role) | `pnpm test:integration` | ✅ 7 passed |
| End-to-end (Chrome, desktop 1440×900 + Pixel 7) | `pnpm test:e2e` | ✅ 10 passed (22 s), zero browser console errors asserted |
| Production build | `pnpm build` | ✅ initial JS 275 kB (87.5 kB gzip), CSS 40 kB; AudioWorklet emitted separately; audio pages lazy-loaded |
| Migrations | `alembic upgrade head` → `downgrade base` → `upgrade head` | ✅ |
| Model ↔ migration drift | `alembic check` | ✅ "No new upgrade operations detected" |
| Seed idempotency | `python -m zema_api.cli seed` ×2 | ✅ 5 instruments, 6 tuning profiles, 5 academies, 3 pathways, 5 algorithms |
| RLS active | `pg_policies` | ✅ 18 policies; app role `zema_app` is `rolsuper=f, rolbypassrls=f` |
| Contracts | `generate-contracts --check` | ✅ up to date |

## 2. Acceptance criteria

| Criterion | Evidence | Status |
| --- | --- | --- |
| Start frontend and backend | Vite :5173 and uvicorn :8000 started; used by E2E | ✅ |
| Health endpoint | `GET /api/health` → 200 `{"status":"ok"}` (curl + E2E) | ✅ |
| Database connectivity & migrations | `/api/health/ready` database check `ok: migrations at head (0002)`; integration suite | ✅ (local Postgres cluster via `pnpm db:local`) |
| Real microphone acquisition & level visualisation | E2E `microphone.spec.ts`: getUserMedia (Chrome fake capture device) → AudioWorklet → meter value > −72 dBFS; quality check produced a real result; stop and navigation release all live tracks | ✅ (fake device) · ⏳ physical mic |
| Onboarding & navigation | Vitest walkthrough + E2E incl. live mic step; every route renders an h1; planned routes show their phase and contain no buttons | ✅ |
| English ↔ Amharic | Vitest + E2E: headings, nav and `<html lang>` switch; persists across reload | ✅ |
| Desktop & mobile layouts | E2E at 1440×900 and Pixel 7; no horizontal scroll; bottom nav + More sheet | ✅ |
| Typecheck, lint, unit tests, builds | table above | ✅ |
| No broken imports / console errors | builds + E2E console assertion | ✅ |
| Unavailable dependencies documented | §4 | ✅ |

Screenshots (from E2E): `docs/screenshots/` — `desktop-home-light.png`,
`desktop-home-dark.png`, `desktop-home-amharic.png`, `desktop-academy-krar.png`,
`desktop-audio-setup-live.png`, `desktop-audio-quality-result.png`,
`desktop-onboarding-microphone.png`, `desktop-pending-studio.png`,
`mobile-home.png`, `mobile-more-sheet.png`, `mobile-audio-setup.png`.

Note on `desktop-audio-quality-result.png`: Chrome's fake device emits a
full-scale beep with digital silence between beeps, so the real analysis
correctly reports −120 dBFS room noise and clipping ("Needs attention").

## 3. Defects found and fixed during verification

1. Audit inserts failed under RLS because SQLAlchemy used `INSERT … RETURNING`
   (users may append but not read audit rows) → audit id is now a client UUID
   and the table disables implicit RETURNING.
2. Readiness probe hung ~130 s on an unreachable database → bounded
   `connect_timeout` (`ZEMA_DATABASE_CONNECT_TIMEOUT_S`, default 5 s).
3. React StrictMode double effects moved focus to `<main>` on first load,
   breaking the skip link → focus logic compares with the previous path/step.
4. UI readiness polling produced 503 console errors when Redis is absent →
   new `GET /api/v1/status` (always 200); `/api/health/ready` stays strict.
5. Superuser DB roles bypass RLS → local cluster, Docker init and CI use a
   `NOSUPERUSER NOBYPASSRLS` role; integration tests assert it.

## 4. Unavailable external dependencies

| Dependency | State | Impact / mitigation |
| --- | --- | --- |
| Docker engine | Docker Desktop installed but engine not responding (WSL distro stopped) | Compose stack and images not built/run. Mitigation: `pnpm db:local` uses installed PostgreSQL 17 binaries |
| Redis | Not installed; no Docker | Queue verified with fakeredis Streams emulation (unit + integration incl. reclaim); readiness reports Redis degraded. CI uses real Redis |
| FFmpeg | Not installed locally | Not needed in Phase 1 (WAV via soundfile); included in Docker image for Phase 3 decoding |
| Supabase project | None configured | JWT verification tested with locally signed tokens (HS256); JWKS path untested against a real issuer; no browser sign-in UI |
| Cloudflare Pages / R2 | Not configured (deploying needs authorisation) | Adapters/config written, not exercised |
| GitHub remote / Actions | No remote | `ci.yml` written, not executed |
| Physical microphone / Safari / iOS / Firefox | Not available to the automated session | Manual checklist pending |

## 5. Known limitations

- Amharic strings are a draft pending fluent review (I18N-002).
- Qenet intervals are 12-TET approximations; Yaredic modes intentionally undefined.
- Curricula are outlines; no lessons published (instructor review required).
- Quality-check thresholds are initial values, not yet calibrated on real devices.
- Test recording (AUD-REC-001) has no automated test.
- No rate limiting, CSP or dependency vulnerability scanning yet.
- Large-grained bundle analysis/performance budgets not yet enforced.
