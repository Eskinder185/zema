# Handoff

## State

Phases 1–5 are implemented and verified locally (see `CHECKPOINT.md`; readiness and blockers in `docs/PRODUCTION_READINESS.md`). Local commits on `main`; remote
`origin` = https://github.com/Eskinder185/zema (empty, nothing pushed). Local-only state: `.env` and the
PostgreSQL cluster in `.data/pg` (port 54329; roles `zema` admin / `zema_app` app, dev passwords).

## Resume in 5 minutes

```bash
pnpm db:local start && pnpm db:migrate && pnpm db:seed   # re-seed after upgrades (algorithm registry); head is migration 0005
pnpm dev -- --worker                                     # API :8000, web :5173, worker (PostgreSQL queue)
# First administrator: sign in once, then
#   uv run --package zema-api python -m zema_api.cli grant-role --subject <dev-subject> --role admin
# E2E serves the web app on :5273 (dev) and a production preview on :4273 (PWA tests) (ZEMA_E2E_WEB_PORT) so it never collides with another app on :5173
pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm test:e2e
pnpm bench:audio                                         # regenerates docs/benchmarks/*
```

## Manual verification checklist (needs people/hardware)

1. Physical microphone: Voice Discovery, Practice Studio exercise assessment, tuner, latency calibration
   (speakers, then headphones to confirm the "not detected" path).
2. Browsers: Chrome/Edge, Firefox, Safari (macOS), iOS Safari (tap to start), Android Chrome.
3. Bluetooth headset: confirm the warning and that listen-then-sing remains usable.
4. Leakage: play a reference through speakers while singing with headphones off; confirm
   "reference-leakage" is reported rather than a score.
5. Import real recordings (solo vocal, mixed choir) and compare the reliability report with the truth.
6. Fluent-Amharic review of `packages/i18n/src/locales/*.am.*` (including `phase3.am.json`).
7. Physical instruments: run `docs/INSTRUMENT_VALIDATION.md` for kebero, tsenatsil, begena and krar; file
   reports in `docs/validation/` before changing any registry limitation.
8. Instructors: define and review traditional patterns/tunings; import them through the authoring workflow.
9. Manual accessibility audit: keyboard-only and screen-reader (NVDA/VoiceOver/TalkBack) passes over onboarding, practice, plan, progress, lyrics editor, content workspace.
10. Browsers/devices for the PWA: install and offline on Safari/iOS, Android Chrome, Firefox; microphone permission and audio-session interruption on real phones.
11. Real learners: watch whether coaching tips, spaced-review gaps and the 70-point mastery threshold feel right; adjust rule thresholds only with a version bump.
12. Review the Amharic text of `phase4.am.json` (coaching explanations, competency titles, workflow labels).

## Phase 2 architecture summary

- Audio path: worklet ring buffer (frame 2048/hop 512 on the sample clock) → MessageChannel → pitch Web
  Worker (`PitchTracker`: decimate → MPM → hysteresis voicing → octave mitigation → median smoothing).
- Shared transport (`Transport`) on the same AudioContext as capture; `usePracticeRun` maps frames to
  timeline time with calibrated/reported latency and scores with `scoreVocalPerformance`.
- Reference pipeline (`zema_audio.pipeline`): PyAV decode (bounded) → MP3 playback derivative → quality →
  pYIN contour → phrases/notes/rhythm → artifacts in storage, cached by (content hash, config hash).
- Queue: `ZEMA_QUEUE_BACKEND=postgres|redis`; workers claim with conditional UPDATE, run jobs in a
  spawned process with timeout, back off, dead-letter, recover stale jobs, honour cancellation.
- Media: private storage, HMAC-signed 15-minute URLs, Range streaming; deletion removes stored files.

## Phase 3 architecture summary

- Event model (`packages/music-engine/src/instruments`): patterns are token step strings (`l/L r/R` kebero heads,
  `x/X` shake, digits/`^n` strings, `s/S` strum, `m/M` mute, `.` rest) → `buildPattern` → `ExpectedEvent[]`.
  `matchEvents` is a one-to-one monotone DP (stored choice matrix); `scoreEvents` (`zema.event-match@1.0.0`)
  returns hits/missed/extra, timing, tempo drift, accents, type/note accuracy or `insufficient-evidence`.
  `coachInstrument` only comments on measured findings.
- Detectors (`packages/audio-engine/src/instruments`): `analyzeStrikes` + `trainStrikeClassifier` (usable only
  with ≥2 classes, ≥4 samples each, separation ≥3, else timing-only), `groupShakeBursts`,
  `estimateHarmonicPitch` (3 sub-windows, octave flag, null when unconfident), `detectPlucks`, synthetic
  voices (`synth.ts`, always labelled synthetic).
- Web (`apps/web/src/features/instruments`): `useInstrumentRun` consumes `useLiveTracker.subscribeBlocks`
  (raw 2048-sample blocks on the sample clock); pads, highway, calibration, tuning studio, pattern editor,
  sample store (IndexedDB), ensemble page. **Pitfall:** the object returned by `useLiveTracker` changes every
  render — depend on its stable members (`running`, `subscribeBlocks`), never on `tracker`, in effects.
- Content classes: `generic-technique` (80 shipped exercises), `traditional-reviewed` (empty), `unverified-draft`
  (local imports/authoring). `content/sources/registry.json` lists every source with caveats.
- Algorithms registered in `seed.py`: `zema.event-match`, `zema.percussion-onset`, `zema.string-pitch`
  (re-run `pnpm db:seed`). No migration in Phase 3.

## Phase 4 architecture summary

- Learning engine (`packages/music-engine/src/learning`): `curriculum.ts` (44 competencies, manifest, validation),
  `mastery.ts` (evidence rules, recommendations, course completion), `spaced.ts` (Leitner schedule),
  `planner.ts` (deterministic sessions, skip/replace), `coach-rules.ts` (19 traceable rules + compatible-config trend),
  `progress.ts` (calendar, totals, series by configuration, bests, before/after, weekly summary, achievements, goals).
  Input is always `AttemptRecord[]` (+ `ManualMark[]`); the web store keeps it local-first and `saveAttempt`/`saveInstrumentAttempt`/
  `saveTuneAttempt` record duration, dimensions, findings and score version.
- Library/studio (`library/`): Ethiopic-aware search, `zema.lyrics/1` with history and LRC/SRT/VTT, `zema.lesson-package/1`
  (safe import, always unverified drafts). AI helpers (`ai/safety.ts`): consent-gated prompts from measured findings only,
  endpoint validation, output sanitising, plan filtering.
- API (`services/api`): migration 0004; routers `content` (workflow), `sharing`, `studio` (lyrics, collections, learner state,
  export), `ai` (encrypted keys, SSRF-safe `ai/client.py`), `admin` (roles). Workflow rules live in `zema_content_guard()`
  (trigger) plus RLS; `roles.py` translates SQLSTATEs to HTTP. `zema_api.cli grant-role` bootstraps administrators.
- Web: pages `LearnPage`, `PlannerPage`, `ProgressPage`, `AchievementsPage`, `LibraryPage`, `FavoritesPage`, `LyricsEditorPage`,
  `InstructorPage` (+ share detail), `ContentPage`, `FeedbackPage`, `AiSettingsPage`; `features/sync` (outbox, merge,
  `useSync`), `pwa/` (service-worker template compiled by the Vite plugin, hooks), `layout/StatusBanners`.
  **Pitfall (again):** effects must not depend on the `useLiveTracker` return object; also avoid calling setState synchronously
  in effects (lint rule) — load data with an inline promise chain.
- Not wired yet: published patterns/tunings/courses/packages are not consumed by the academies; published items have no audio.

## Reusable pieces for Phase 5

Learner state (`store.ts`: tuningProfiles, strikeCalibrations, customPatterns, manualDone), the review-state
fields on patterns/tuning profiles, the registry/i18n/RLS patterns, `compatible-config-hash` progress
comparison, `Transport`, `Ensemble` mixer.

## Phase 5 architecture summary

* API: `HardeningMiddleware` (pure ASGI) wraps the app: request id → body limit → auth-failure lockout → cost-based rate limit →
  security headers → sanitised access log + metrics. Limits are in `ratelimit.py` (`RULES`); thresholds for alerts in `routers/admin.py`
  (`ALERTS`). Account deletion/retention in `privacy.py` (system RLS context). Worker: heartbeat every 15 s, retention purge hourly.
* Web: CSP/headers come from `apps/web/security-headers.mjs` only (Vite plugin → `_headers`, `vite preview`, nginx via
  `scripts/gen-web-headers.mjs`). No inline scripts (`public/theme-init.js`). Audio contexts via `createAudioContext()`.
  Hosted sign-in client in `features/auth/` (Supabase email/password, sessionStorage tokens).
* Delivery: `docker-compose.prod.yml`, `docker-compose.gpu-worker.yml`, Caddy, `scripts/{deploy,rollback,backup,restore}.*`,
  `.github/workflows/{ci,release,deploy}.yml` (SHA-pinned; **never executed**).
* Evidence tooling: `scripts/{scan-secrets,audit-deps,gen-notices,gen-readiness,backup-drill}.mjs`; `pnpm bench:audio`;
  `tests/e2e/{browsers,long-session,phase5,phase5-denied-mic}.spec.ts`.

## Next: owner-authorised steps (nothing below has been done)

1. Decide: create the remote repository (`origin` is configured but empty), choose a software licence, choose hosting.
2. Push only when you authorise it; configure GitHub environments/secrets/branch protection (`docs/CI_CD.md`); let CI run and fix what breaks.
3. Stand up **staging** from `docs/DEPLOYMENT.md` (build images, Compose, Supabase project, R2 bucket); run the smoke checklist; exercise
   backup/restore on staging data.
4. Run `docs/REAL_DEVICE_CHECKLIST.md` and `docs/INSTRUMENT_VALIDATION.md` with real devices, instruments and instructors; add the
   results next to the synthetic benchmarks and update the registry limitations.
5. Legal review of the privacy/terms drafts; instructor and native-speaker content review; accessibility audit with assistive technology.
6. Only then consider a public release; tag it yourself. Do not invent a remote, deployment, tag or release status.
