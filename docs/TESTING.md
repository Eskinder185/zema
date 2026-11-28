# Testing

| Layer | Tool | Location | Command | Services |
| --- | --- | --- | --- | --- |
| TS unit/component | Vitest 5 (+ jsdom, Testing Library) | `packages/*/test`, `apps/web/src/**/*.test.tsx` | `pnpm test:web` | none |
| Python unit | pytest 9 | `services/*/tests/test_unit.py`, `services/worker/tests`, `packages/audio-engine/tests` | `pnpm test:py` | none (fakeredis) |
| Integration | pytest `-m integration` | `services/api/tests/test_integration.py` | `pnpm test:integration` | PostgreSQL (non-superuser role) |
| End-to-end | Playwright | `tests/e2e` | `pnpm test:e2e` | starts API + web; DB optional but recommended |
| Static | tsc, mypy --strict, ESLint (+ jsx-a11y, react-hooks), ruff | — | `pnpm typecheck`, `pnpm lint` | none |
| Contracts | openapi-typescript drift check | `scripts/generate-contracts.mjs --check` | in CI | none |
| Security / supply chain | secret scan, pip-audit + pnpm audit, notices check | `scripts/scan-secrets.mjs`, `audit-deps.mjs`, `gen-notices.mjs --check` | `pnpm scan:secrets` · `pnpm audit:deps` · `pnpm notices:check` | none |
| Cross-engine smoke | Playwright Firefox + WebKit | `tests/e2e/browsers.spec.ts` | `ZEMA_BROWSER_MATRIX=1 pnpm exec playwright test tests/e2e/browsers.spec.ts --project=firefox --project=webkit` | built preview |
| Backup/restore drill | script | `scripts/backup-drill.mjs` | `pnpm backup:drill` | local PostgreSQL cluster |
| Traceability | registry validator | `scripts/check-registry.mjs` | `pnpm registry:check` (part of lint) | none |

## Integration database

Set `ZEMA_TEST_DATABASE_URL` (in `.env` or the environment) to a disposable
database owned by a **non-superuser** role without BYPASSRLS — e.g. the
`zema_test` database created by `pnpm db:local init` or by
`infrastructure/postgres/init-app-role.sql`. The session fixture asserts the
role, migrates down to base and up to head, then seeds. Tests cover readiness,
seeded catalog, dev-user provisioning, preferences round trip, RLS isolation
(read, write `WITH CHECK`, anonymous, audit privacy), immutability triggers and
FK restrictions, and the job lifecycle through the worker with real pYIN.

## Audio testing strategy

- DSP is tested with deterministic synthetic signals (sines, harmonic tones,
  seeded noise) — accuracy thresholds are asserted (e.g. YIN within 0.5 %).
- `MicrophoneSession` lifecycle is tested with injected fakes (start, events,
  idempotent release, permission denial).
- E2E uses Chrome's `--use-fake-device-for-media-stream`, which feeds a real
  generated audio stream through `getUserMedia`, so capture → AudioWorklet →
  metering → quality check → release runs unmodified. E2E also verifies that
  navigating away stops all live `MediaStreamTrack`s.
- Not automated (manual checklist each phase): physical microphones, Bluetooth
  headsets, Safari/iOS gesture flow, Firefox permission UI.

## Phase 5 additions

* `services/api/tests/test_phase5_integration.py`: every OpenAPI route is classified (public/authenticated) and anonymous access is
  asserted; two-user isolation across libraries, shares, sessions, collections; security headers, request ids, CORS, body limit,
  rate limits and lockout, generic 500s, log hygiene (no tokens/ids/query strings), account deletion, retention purge, admin ops.
* E2E: `phase5.spec.ts` (privacy and deletion journey, operations gating, expired session, API outage, corrupt/invalid files,
  cross-user access, large text), `phase5-denied-mic.spec.ts`, `long-session.spec.ts` (resource benchmark, writes
  `docs/benchmarks/system-benchmark.*`), `pwa.spec.ts` (CSP/headers on a production build), axe over 18 pages with WCAG 2.2 AA tags.
* Reporting rule: synthetic, recorded-reference and live-user results are always reported separately
  (`docs/AUDIO_BENCHMARK_REPORT.md`); automated accessibility results are never presented as conformance
  (`docs/ACCESSIBILITY_REPORT.md`); emulated viewports are never presented as device testing (`docs/BROWSER_COMPATIBILITY.md`).

## Rules

- Never assert on random data; seed generators.
- Do not mock the thing under test; mock only external boundaries.
- E2E tests fail on any browser console error (`tests/e2e/fixtures.ts`).
- Record actual results (counts, durations, failures) in `CHECKPOINT.md`.

## Phase 4 test notes

* **End-to-end ports:** the dev build is served on `ZEMA_E2E_WEB_PORT` (default 5273; `global-setup` refuses to run if
  the page there is not ZEMA). The PWA tests use a **production build** served by `vite preview` on
  `ZEMA_E2E_PREVIEW_PORT` (default 4273) — the Playwright `webServer` builds it first. The service worker is not registered
  in development.
* **Roles:** specs create separate browser sessions with their own identities and grant roles through the real
  `python -m zema_api.cli grant-role` command (see `signedInContext` in `tests/e2e/helpers.ts`).
* **Accessibility:** `tests/e2e/phase4.spec.ts` runs axe (WCAG 2.0/2.1 A and AA) on thirteen pages at desktop and phone
  width and fails on serious/critical violations or horizontal overflow. This does **not** replace a manual keyboard and
  screen-reader audit.
* **AI:** the browser-side local-model flow is tested with route-mocked responses; the server-side proxy is tested
  against a local fake OpenAI-compatible server (`services/api/tests/test_phase4_integration.py`). No real AI provider is
  contacted by any test.
* **Seeded fixtures:** two specs seed a fixed attempt record into local storage to give the screen under test something to
  explain; the guest journey asserts that without such a record nothing is shown.
* **Database permission tests** run as the non-superuser application role and also attempt direct SQL bypasses.
