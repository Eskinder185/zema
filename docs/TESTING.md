# Testing

| Layer | Tool | Location | Command | Services |
| --- | --- | --- | --- | --- |
| TS unit/component | Vitest 5 (+ jsdom, Testing Library) | `packages/*/test`, `apps/web/src/**/*.test.tsx` | `pnpm test:web` | none |
| Python unit | pytest 9 | `services/*/tests/test_unit.py`, `services/worker/tests`, `packages/audio-engine/tests` | `pnpm test:py` | none (fakeredis) |
| Integration | pytest `-m integration` | `services/api/tests/test_integration.py` | `pnpm test:integration` | PostgreSQL (non-superuser role) |
| End-to-end | Playwright | `tests/e2e` | `pnpm test:e2e` | starts API + web; DB optional but recommended |
| Static | tsc, mypy --strict, ESLint (+ jsx-a11y, react-hooks), ruff | — | `pnpm typecheck`, `pnpm lint` | none |
| Contracts | openapi-typescript drift check | `scripts/generate-contracts.mjs --check` | in CI | none |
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

## Rules

- Never assert on random data; seed generators.
- Do not mock the thing under test; mock only external boundaries.
- E2E tests fail on any browser console error (`tests/e2e/fixtures.ts`).
- Record actual results (counts, durations, failures) in `CHECKPOINT.md`.
