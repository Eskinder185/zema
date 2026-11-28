# Architecture

## 1. System overview

```
 Browser (React SPA, Cloudflare Pages)                    Hosted services (Linux containers)
 ┌──────────────────────────────────────────┐            ┌───────────────────────────────┐
 │ UI shell · routes · i18n (en/am/gez)      │  HTTPS     │ FastAPI (services/api)        │
 │ @zema/audio-engine                        │──/api/───▶ │  auth (Supabase JWT | dev)    │
 │  getUserMedia → AudioWorklet (frames,     │            │  RLS-scoped SQLAlchemy        │
 │  sample-clock timestamps) → YIN, levels   │            │  enqueue jobs ───────┐        │
 │  AnalyserNode → canvas visualisations     │            └──────────┬───────────┼────────┘
 │ @zema/music-engine (scoring, ranges)      │                       │           ▼
 │ local profile (localStorage, guest mode)  │            ┌──────────▼──┐  ┌─────────────┐
 └──────────────────────────────────────────┘            │ PostgreSQL  │  │ Redis Streams│
                                                          │ (RLS, audit)│  │ job ids      │
                                                          └──────▲──────┘  └──────┬──────┘
                                                                 │                │
                                                          ┌──────┴────────────────▼──────┐
                                                          │ Worker (services/worker)      │
                                                          │ zema_audio: librosa pYIN, …   │
                                                          │ S3/R2 media (storage adapter) │
                                                          └───────────────────────────────┘
```

Live practice feedback runs **entirely in the browser** (low latency, private).
The server handles accounts, persistence, catalog content and heavy offline
analysis (reference recordings, imports) in the worker.

## 2. Components

| Component | Technology | Responsibility |
| --- | --- | --- |
| `apps/web` | React 19, TS 5.9, Vite 8, Tailwind 4, React Router 8, i18next, zustand, Radix primitives, lucide | Shell, routing, onboarding, settings, audio setup UI |
| `packages/audio-engine` (TS) | Web Audio, AudioWorklet | Capture lifecycle, capability detection, timebase, DSP (levels, YIN, FFT, resample, quality), recorder, analysis contracts |
| `packages/audio-engine` (Python `py/zema_audio`) | NumPy, SciPy, librosa | Offline analysis (pYIN, stats) with the same timebase contract |
| `packages/music-engine` | TS | Pitch theory, qenet data, vocal-range guardrails, versioned scoring |
| `packages/ui` | React, Tailwind | Tokens, accessible components, canvas meter/waveform/spectrum |
| `packages/i18n` | TS | en/am resources (type-enforced parity), Ethiopic utilities |
| `packages/contracts` | openapi-typescript | Generated API types + typed fetch client |
| `content` | JSON | Catalog source of truth for web and API seed |
| `services/api` | FastAPI 0.165, SQLAlchemy 2.1, Alembic, psycopg 3, PyJWT | REST API, auth, RLS context, migrations, seed |
| `services/worker` | Redis Streams | Durable job execution with retries and reclaim |

## 3. Environments

| Env | Frontend | API/worker | Auth | Data |
| --- | --- | --- | --- | --- |
| development | Vite dev server (proxy `/api`) | uvicorn / Docker Compose | dev identity allowed | local Postgres (Docker or `pnpm db:local`), optional Redis, local storage |
| test | Vitest/jsdom, Playwright | TestClient, uvicorn | dev identity allowed | disposable `zema_test` DB, fakeredis |
| staging | Cloudflare Pages preview | hosted containers | Supabase only | managed Postgres + Redis + R2 |
| production | Cloudflare Pages | hosted containers | Supabase only | managed Postgres + Redis + R2 |

Settings validation refuses dev auth, wildcard CORS and default DB credentials
outside development/test. Static hosting never runs Python: the SPA calls a
separately hosted API through `VITE_API_BASE_URL`.

## 4. Decision log

| # | Decision | Rationale / trade-offs |
| --- | --- | --- |
| AD-01 | pnpm workspaces + uv workspace in one repo | Single source of truth, shared CI; two package managers is the cost of best-in-class TS and Python audio tooling |
| AD-02 | TypeScript 5.9 (not 7.0) and ESLint 9 | typescript-eslint and openapi-typescript do not yet support TS 7; jsx-a11y does not support ESLint 10 |
| AD-03 | Python 3.13 | NumPy 2.5 / SciPy 1.18 / librosa 1.0 require ≥3.12 |
| AD-04 | Source-first internal TS packages (no build step) | Vite and tsc consume `src/` directly; faster iteration, no stale builds |
| AD-05 | Live analysis in the browser; server only for offline jobs | Latency and privacy; works without an account or network |
| AD-06 | AudioWorklet + sample-clock timestamps | Glitch-free capture off the main thread; deterministic timing independent of rendering |
| AD-07 | YIN in TS, pYIN in Python | YIN is cheap enough per block in JS; pYIN gives better offline accuracy for references |
| AD-08 | PostgreSQL RLS with FORCE + per-transaction settings | Defence in depth beyond API checks; requires non-superuser role (documented, asserted in tests) |
| AD-09 | Redis Streams + Postgres as job source of truth | At-least-once delivery, reclaim of stalled work, no extra broker dependency; handlers must be idempotent |
| AD-10 | String + CHECK constraints instead of PG enums | Easier, transactional migrations when vocabularies grow |
| AD-11 | Immutable analysis artifacts + algorithm registry | Historic scores remain interpretable when algorithms or references change |
| AD-12 | Supabase JWT verification server-side; browser sign-in later | Hosted auth without vendor lock-in in the API; UI flow deferred until a project exists |
| AD-13 | Local Postgres cluster script as Docker alternative | Windows machines without a running Docker engine can still develop and run integration tests |
| AD-14 | Self-hosted OFL fonts via Fontsource | Ethiopic rendering without system fonts; redistribution permitted |
| AD-15 | Route-level code splitting | Initial JS 275 kB (87 kB gzip); audio pages load on demand |
| AD-16 | Generated API contracts with CI drift check | Frontend types always match the API |

## 5. Request flow (authenticated)

1. Browser sends `Authorization: Bearer <supabase-jwt>` (or `X-Zema-Dev-User` in development).
2. `get_principal` verifies; `provision_user` upserts the user under a system RLS context.
3. `set_user_context` stores the user id in `session.info`; an `after_begin`
   listener applies `zema.user_id`/`zema.system` with `set_config(..., true)` on every transaction.
4. Queries see only rows allowed by RLS; writes are checked by `WITH CHECK`.
5. Mutations append audit events (no read-back: users cannot read the audit log).

---

## Phase 2 decisions

| # | Decision | Rationale |
| --- | --- | --- |
| AD-17 | Pitch tracking in a dedicated Web Worker fed straight from the worklet over a MessageChannel | Keeps DSP off both the audio thread and the UI thread; the UI only receives finished frames |
| AD-18 | MPM default, YIN retained; neural estimators optional and not bundled | Benchmarked; meets targets without licence/hardware cost |
| AD-19 | One shared AudioContext for capture and playback | Single sample clock → no drift between targets, playback and frames |
| AD-20 | Scoring runs client-side in open deterministic code; server stores versioned results | Low latency/privacy; server re-scoring is a later hardening step |
| AD-21 | PostgreSQL `SKIP LOCKED` queue as default, Redis Streams optional | Works without extra services on Windows/dev; same job semantics and idempotency |
| AD-22 | Jobs run in a spawned child process with timeout and kill | A crashing or runaway decode cannot take down the worker |
| AD-23 | PyAV (bundled FFmpeg libraries) instead of shelling out to ffmpeg | No shell execution; bounded in-process decoding |
| AD-24 | Signed short-lived media URLs | `<audio>` cannot send auth headers; links expire and are bound to asset and user |
| AD-25 | Open-begin DTW + separately measured timing | Pitch aligns despite early singing while timing mistakes are still reported |

## Phase 3 decisions

| Decision | Rationale |
| --- | --- |
| Patterns are token strings validated against a whitelist | Compact, diff-able, safe to import; imports are forced to `unverified-draft` / review pending |
| Tunings are user-defined cents-above-tonic profiles with tolerances; templates are `template-unreviewed` | No traditional tuning is hardcoded; Ethiopian modes are not forced into 12-TET |
| Head classification is opt-in via calibration with a separability gate | Never invent labels; timing-only fallback |
| Event scoring is a pure function in `music-engine` (`zema.event-match`) | Deterministic, versioned, shared by all four academies and virtual/microphone input |
| Instrument attempts reuse the existing attempts API (metrics and findings only) plus a local copy; no new migration | Offline-first, no audio leaves the device; richer instrument-specific tables can follow the Phase 4 review design |
| E2E port 5273 with a wrong-app guard | A different local app owned 5173 and was tested by mistake once |

## Phase 4 decisions

| Decision | Rationale |
| --- | --- |
| Learning logic (curriculum, mastery, planner, spaced repetition, coaching rules, progress) is pure TypeScript in `packages/music-engine/src/learning` | Deterministic, versioned, unit-tested without a browser or server; works offline and for guests |
| Everything is derived from recorded attempts (`AttemptRecord`); nothing is stored as a score the learner did not earn | No fabricated progress; recompute is always consistent with history |
| Prerequisites order recommendations but never lock content; manual and instructor confirmation are first-class | Microphone limits must not block learning |
| Trends, personal bests and coaching compare only attempts with the same configuration hash | A scoring or reference change cannot masquerade as improvement |
| Content workflow rules live in the database (trigger + RLS) as well as the API | A bug or direct SQL access cannot publish unreviewed content |
| Sharing is per item, per instructor, active-only, with the share re-checked on every media fetch | Revocation is immediate; nothing is public |
| AI is a replaceable, optional layer: prompts are built from measured findings only; replies are untrusted plain text | Deterministic mode is the default and the product never depends on a model |
| External AI calls go through the API with encrypted keys, endpoint validation and address pinning | Keys stay out of browsers and bundles; no server-side request forgery |
| Local-first with an outbox and optimistic-version sync (`learner_state`) | Offline practice never loses results; devices never silently overwrite each other |
| The service worker is generated at build time and never handles `/api/` | Nothing private is cached; a content-hashed build id updates the worker on every deploy |
| Local data records its owner; a different account on the same device is held apart until the learner removes it | Shared-device safety |

### Learning data flow

`ExercisePlayer` / `useInstrumentRun` / `TuningStudio` → `saveAttempt` (local `AttemptRecord` with duration, dimensions,
findings, score version) → outbox → `/practice/sessions` (when signed in). `useLearning` derives competency progress;
`PlannerPage`, `ProgressPage`, `HomePage` and coaching read only that record.

