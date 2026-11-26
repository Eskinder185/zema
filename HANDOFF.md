# Handoff

## State

Phases 1–2 are implemented and verified (see `CHECKPOINT.md`). Two local commits on `main`; remote
`origin` = https://github.com/Eskinder185/zema (empty, nothing pushed). Local-only state: `.env` and the
PostgreSQL cluster in `.data/pg` (port 54329; roles `zema` admin / `zema_app` app, dev passwords).

## Resume in 5 minutes

```bash
pnpm db:local start && pnpm db:migrate && pnpm db:seed   # re-seed after upgrades (algorithm registry)
pnpm dev -- --worker                                     # API :8000, web :5173, worker (PostgreSQL queue)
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
6. Fluent-Amharic review of `packages/i18n/src/locales/*.am.*`.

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

## Reusable engines for Phase 3

`detectOnsets` / `onsetDetectionFunction` (spectral flux + energy, adaptive threshold, min IOI),
`Transport` (count-in, loop, speed), `renderClicks`, `renderNotes`, `scoreOnsetTiming`,
`PitchTracker`, `analyseCalibration`, `useLiveTracker`, `usePracticeRun`, the registry/i18n/RLS patterns.

## Next: Phase 3 (traditional instruments)

Shared event model + scoring plugins; kebero, tsenatsil, begena, krar academies with virtual input and
microphone practice; source registry; instructor-reviewed vs generic content separation; ensemble studio;
authoring; onset/pitch benchmarks with synthetic fixtures (clearly labelled) and a physical-validation
protocol. Do not invent traditional strokes, patterns, tunings or liturgical roles.
