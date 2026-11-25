# Handoff — Phase 1 → Phase 2

## Where things stand

Phase 1 foundation is implemented and verified (see `CHECKPOINT.md`). Nothing
has been committed, pushed or deployed. Local state that is *not* in git:
`.env` (points at the local cluster) and `.data/pg` (PostgreSQL cluster on
127.0.0.1:54329, roles `zema` admin / `zema_app` app, dev-only passwords).

## Resume in 5 minutes

```bash
pnpm db:local start          # or: pnpm docker:up  (once Docker works)
pnpm dev                     # API :8000 + web :5173
pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm test:e2e
```

## Open items carried from Phase 1

1. Run `pnpm docker:up` when the Docker engine is available; verify the worker
   against real Redis (`POST /api/v1/jobs {"type":"audio.selftest"}` as a dev user).
2. Manual audio checklist on physical devices: Chrome/Edge/Firefox desktop,
   Safari macOS, iOS Safari (tap-to-start), Android Chrome, a Bluetooth headset.
   Record results in `CHECKPOINT.md`.
3. Fluent Amharic review of `packages/i18n/src/locales/am.ts`.
4. Push to a GitHub remote (with authorisation) and confirm `ci.yml` passes.

## Phase 2 instructions — Voice & pitch engine

Read first: `AGENTS.md`, `docs/AUDIO_ENGINE_SPEC.md`, `docs/IMPLEMENTATION_PLAN.md` §Phase 2.

1. **Pitch tracker** (`packages/audio-engine/src/dsp/`): implement a
   `PitchTracker` (`FrameAnalyzer<PitchEstimate>`) wrapping `YinPitchEstimator`
   with hop < block (overlapping frames inside the worklet or main thread),
   median smoothing and octave-jump suppression. Register `zema.pitch-tracker@1.0.0`
   in `zema_api/seed.py`. Benchmark on synthetic glides/vibrato.
2. **Latency calibration**: implement `LatencyCalibrator` (click train via an
   `AudioBufferSourceNode`, onset detection on captured frames, median & jitter);
   persist per device label; expose in Audio Device Setup (replace the Phase-2 note).
3. **Tuner page** (`/tuner`): replace `PendingPage` with a real tuner using
   `nearestNote` and qenet targets from `QENETS` + `content/catalog/instruments.json`;
   keep begena per-string targets marked provisional until instructor review.
4. **Voice Discovery**: wire steps 2–5 to the tracker; feed `estimateVocalRange`;
   show "insufficient data" states; persist to `vocal_profiles` via a new API
   endpoint (RLS already in place). Never show a single definitive voice type.
5. **Warm-up & Practice Studio**: target-pitch exercises with a canvas pitch
   lane; score with `scorePitchAccuracy` and persist `practice_sessions` +
   immutable `performance_metrics` (new endpoints, new contracts).
6. Update `routes.ts` statuses, `feature-registry.json`, translations (en + am),
   tests (unit + E2E with fake device), and `CHECKPOINT.md`.

Constraints to keep: sample clock is authoritative; release audio on exit;
no simulated results; algorithm versions on every persisted score.
