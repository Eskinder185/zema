# Implementation Plan

Five phases. Each phase ends only when its exit criteria are met **with
recorded evidence** in `CHECKPOINT.md`. Requirement IDs refer to
`docs/feature-registry.json`.

## Phase 1 — Foundation (this phase)

Scope: monorepo & tooling, architecture docs, design system, full navigation
with honest status, onboarding, guest mode, en/am, audio capture/metering/
quality check, capability detection, analysis interfaces, data model with RLS,
API (health, auth, preferences, catalog, jobs), worker, CI, deployment adapters.

Exit criteria:
- [x] Frontend and backend start; health endpoint verified
- [x] Migrations apply (up/down/up) on PostgreSQL; seed idempotent; no model drift
- [x] Real microphone acquisition and level visualisation verified (Chrome fake capture device, E2E)
- [x] Onboarding, navigation, en/am switching, desktop & mobile layouts verified (E2E)
- [x] Type checking, linting, unit, integration and E2E tests, production build pass
- [x] No unexpected browser console errors (asserted in E2E)
- [x] Unavailable external dependencies documented
- [ ] Docker Compose stack run end-to-end (blocked: Docker engine unavailable in Phase-1 environment)
- [ ] Physical-microphone manual check on Safari/iOS and Firefox (needs a device session)

## Phase 2 — Voice & pitch engine

- Pitch tracker with smoothing (YIN + median/Viterbi), confidence handling, octave-error suppression (`AUD-PITCH-002`)
- Active latency calibration and per-device storage (`AUD-LAT-002`)
- Instrument tuner for voice/krar/begena with qenet-aware targets (`TUNER-001`)
- Voice Discovery range test wired to `estimateVocalRange`; store `vocal_profiles` (`VOICE-002`)
- Daily Warm-up exercises with live feedback (`WARM-001`)
- Practice Studio: live pitch line over a target, record & compare (`STUDIO-001`)
- Practice sessions + metrics persisted with algorithm versions; calibrate quality thresholds on real devices

Exit: measured feedback latency on target browsers; pitch accuracy benchmark on
synthetic + consented recordings (median error < 10 cents for sustained tones);
range test refuses insufficient data; E2E on Chrome/Firefox/WebKit.

## Phase 3 — Mezmur library & imports

- Rights workflow and `content_rights` admin; publication workflow for mezmur
- Reference analysis job (`audio.analyze_reference`, FFmpeg decode, immutable contours in R2)
- User audio imports with private storage and background analysis (`IMP-001`)
- Lyrics: Amharic, Ge'ez, transliteration, translation; timestamped segments editor
- Sing-along with alignment (`ReferenceSynchronizer`) and `zema.pitch-accuracy` scoring
- Mezmur Academy lessons (after instructor review); favorites (`FAV-001`)

Exit: a rights-cleared mezmur can be imported, analysed, practised and scored
end-to-end; rescoring preserves historic results.

## Phase 4 — Instrument academies

- Onset detection (spectral flux / complex domain) and beat tracking
- Kebero stroke classification and pattern scoring; tsenatsil pulse synchrony
- Begena and krar tuning profiles defined with instructors; technique feedback
- Rhythm Studio with instructor-reviewed patterns (`RHY-001`)

Exit: each instrument academy offers at least one reviewed lesson with real
analysis; timing accuracy benchmark documented.

## Phase 5 — Progress, teaching & production

- Performance history, achievements, rule-based recommendations
- Instructor workspace (reviews, assignments), content management UI
- Supabase sign-in UI; account deletion & data export
- Rate limiting, CSP, dependency scanning, observability, backups
- Accessibility audit (axe + screen readers), performance budgets
- Staging and production deployment (with explicit authorisation)

Exit: security review, accessibility audit, load test and recovery drill recorded.
