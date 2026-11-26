# Checkpoint

Latest verified checkpoint: **Phase 3 — Traditional instrument academies** (2026-11-25).
Environment: Windows 11 Home, Node 22.18, pnpm 10.15, Python 3.13 (uv 0.13.6), PostgreSQL 17.9 (local
cluster via `pnpm db:local`), Google Chrome with Playwright fake capture devices. Docker engine and Redis
were unavailable. Nothing has been pushed or deployed.

Software release status: **not production-ready** (Phase 5 gates not started). See limitations.

**E2E note:** Playwright now serves the web app on port **5273** (`ZEMA_E2E_WEB_PORT`) and `global-setup`
refuses to run if the page on that port is not ZEMA. A first Phase 3 run tested a different local app that
owned port 5173; it was caught, the port was moved, and none of those results are counted below.

---

## Phase 3 — verified results

| Check | Command | Result |
| --- | --- | --- |
| TypeScript types | `pnpm typecheck` | ✅ |
| Python types (strict) | `uv run mypy` | ✅ 45 source files |
| ESLint + ruff + registry + i18n keys | `pnpm lint` | ✅ registry 86 requirements (65 implemented, 13 partial, 7 pending), 24 routes cross-checked |
| Frontend/unit tests | `pnpm test:web` | ✅ 210 passed (audio-engine 91, music-engine 69, i18n 17, ui 4, web 29) |
| Python unit tests | `pnpm test:py` | ✅ 45 passed |
| Integration (PostgreSQL, non-superuser role) | `pnpm test:integration` | ✅ 14 passed (no schema change in Phase 3) |
| End-to-end (Chrome, desktop + Pixel 7 viewport) | `pnpm test:e2e` | ✅ 32 passed (3.7 min) |
| Production build | `pnpm build` | ✅ initial JS 256 kB (80.8 kB gzip) |
| Model ↔ migration drift | `alembic check` | ✅ none (head 0003) |
| API contracts | `generate-contracts --check` | ✅ up to date |
| Benchmarks | `pnpm bench:audio` | ✅ regenerated `docs/benchmarks/instrument-benchmark.{md,json}` |

### What Phase 3 delivers, by input path

| Capability | Virtual input (touch / mouse / keyboard) | Microphone (Chrome fake capture device, synthetic audio) | Physical instrument |
| --- | --- | --- | --- |
| Kebero, tsenatsil, begena, krar academies: 20 generic exercises each, levels, progress | ✅ E2E: 4 × (20 exercises, banner, empty traditional collection, 0/20) | n/a | n/a |
| Timed practice with count-in, metronome, loop, scoring | ✅ E2E: kebero run accounted hits + missed = 8; no input → "Not enough evidence" | ✅ E2E: kebero strikes and tsenatsil shakes through real getUserMedia → worklet → analysis | **Not tested** |
| Kebero head classification | n/a | Mechanism tested; falls back to **timing-only** when classes are not separable (E2E: identical sounds) | **Not tested** |
| Shake grouping (tsenatsil) | ✅ (device-motion toggle is optional, permissioned, detects shakes only) | ✅ E2E: 4–6 shakes detected per 6 s | **Not tested** |
| String tuning profiles (user-defined, per-string, never hardcoded) | ✅ E2E: import validation, krar string board follows profile, exercises needing more strings are blocked | ✅ E2E: tuner reads a confident in-tune value for a synthetic G3 pluck | **Not tested** |
| Strum / chord recognition | Scored for timing only | **Not attempted** (monophonic estimator refuses chords) | — |
| Ensemble Studio, pattern authoring, sample import, source registry | ✅ E2E | n/a | n/a |
| Mobile layout (no horizontal scroll, touch pads respond) | ✅ E2E for all four academies | — | — |

Traditional content: `TRADITIONAL_COLLECTION` is **empty by design**; no stroke vocabulary, pattern, tuning or
liturgical rule is claimed as traditional. Imports are validated and can never declare themselves reviewed.
Source registry entries are all secondary/unverified. See `docs/CURRICULUM.md`.

### Benchmarks (synthetic only — `docs/benchmarks/instrument-benchmark.md`)

Clean percussion median onset error 10.7 ms (target <35 ms ✅), P95 ≈ 25 ms, precision/recall 1.0 including
90 ms spacing, tempo change and 3 dB SNR noise (median 13.3 ms). Echo (35 % delayed copy) produces extra
events (precision 0.5) — a documented limitation. Shakes: 36/36 found. Plucks: median |error| 4.9 cents,
0 octave errors, one refused (no confident pitch), noise/silence refused. Processing ≈ 16 ms per audio second.
**These prove algorithm behaviour on synthetic signals, not accuracy on physical instruments.**
Physical validation: `docs/INSTRUMENT_VALIDATION.md` (status: not performed).

### Defects found and fixed during Phase 3 verification

1. Event matching backtracking looped on float equality → stored choice matrix.
2. Several catalog patterns had fewer than four events (not scoreable) → extended.
3. Drift threshold too coarse for the test tempo change → 1.5 %.
4. Benchmark fixtures (accelerating tempo gap, double-scaled processing units) were wrong → fixed.
5. **Tuner never produced a reading in the browser**: `useLiveTracker` returns a new object every render and the
   live-tuning effect depended on it, so each display-frame re-render cleared the sample ring and restarted the
   interval. Caught by the string-tuning E2E; the effect now depends only on stable members.
6. E2E selectors matched multiple elements (tonic input, "String 1" vs "String 10") → made exact.

### Known limitations (Phase 3, additional to Phase 2)

- No physical-instrument validation of any detector; no real recordings were used.
- Head classification may be unusable with real kebero recordings; the app then reports timing-only.
- Speaker bleed/echo creates extra detected events.
- No strum/chord recognition; strum and mute events are timing-only.
- Traditional patterns, tunings and the Yaredic modes await instructor definition and review.
- Amharic Phase 3 strings are a draft pending native review.
- The ensemble studio's vocal track relies on the learner's own imports; no rights-cleared catalogue exists.

---

## Phase 2 — verified results (retained)


| Check | Command | Result |
| --- | --- | --- |
| TypeScript types (8 packages) | `pnpm typecheck` | ✅ |
| Python types (strict) | `uv run mypy` | ✅ 45 source files |
| ESLint + ruff + registry + i18n keys | `pnpm lint` | ✅ 0 errors, 0 warnings; registry 74 requirements (56 implemented, 9 partial, 8 pending) |
| Frontend/unit tests | `pnpm test:web` | ✅ 160 passed (audio-engine 71, music-engine 40, i18n 17, ui 4, web 28) |
| Python unit tests | `pnpm test:py` | ✅ 45 passed |
| Integration (PostgreSQL, non-superuser role) | `pnpm test:integration` | ✅ 14 passed |
| End-to-end (Chrome, desktop + Pixel 7 viewport) | `pnpm test:e2e` | ✅ 16 passed (2.8 min) |
| Production build | `pnpm build` | ✅ initial JS 279 kB (88.6 kB gzip); worklet and workers emitted as separate modules |
| Model ↔ migration drift | `alembic check` | ✅ none (head 0003; up/down/up verified) |
| API contracts | `generate-contracts --check` | ✅ up to date |

### Phase 2 requirement evidence

| Requirement | Evidence |
| --- | --- |
| Import real audio → playable media | `test_import_to_practice_journey`: WAV upload → worker → MP3 derivative served via signed URL, HTTP Range 206 verified; E2E asserts the `<audio>` element reaches a >3.5 s duration |
| Processing creates valid, non-empty artifacts | Same test: analysis row, melody JSON (>200 voiced frames, 2 phrases), waveform, report with decode details; cached re-analysis verified |
| Off-pitch singing reduces the right metric | `vocal-score` unit tests (flat −90 cents lowers absolute accuracy, relative accuracy stays high); E2E: tone 80 cents flat scores <55 with "cents below/lower" feedback while an on-pitch tone scores ≥65 |
| Silence cannot earn a score | Unit test + E2E (silence file → "Not enough evidence to score", no score element) |
| Playback controls stay synchronised | Transport unit tests (speed, seek, loop mapping); the studio pipeline uses one AudioContext clock |
| Transposition changes targets correctly | Unit test: singing the original key against a +3 target is penalised; `transformMelody` is the single transform for audio, targets and scoring |
| Invalid media safely rejected | Integration: PDF-as-mp3 → 415, empty → 400, oversize → 413, corrupt WAV → permanent job failure (process-isolated), item stays listed |
| Private recordings inaccessible to others | Integration with two users: item, analysis, media URL, job, patch and delete all 404; forged/retargeted media tokens 403; RLS test |
| Real microphone session completed | E2E through Chrome's fake capture device (real getUserMedia → worklet → worker → scoring). **Physical microphone: not tested** |

### Benchmarks (synthetic only — see `docs/benchmarks/`)

Browser tracker (`pnpm bench:audio`, i7-14700F, Node 22): median steady-tone error 0.0–0.2 cents (pure and
harmonic, 22.05–48 kHz); false-positive rate on silence and broadband noise 0; octave-error rate 0 for
clean tones; vibrato ±50 cents median error 12.5 cents (MPM) vs 19 (YIN); sweep 12.6 vs 20.4. Per-frame
processing median 0.29 ms (MPM). Server pYIN: steady tones median ≤0.63 cents (worst case 10.7 cents at
the lowest frequencies); a 60 s recording analysed in 2.4 s (24.7× real time).
Engineering targets: median steady-tone error <15 cents ✅; feedback latency <150 ms —
**not measured end to end**: block size 2048 samples (≈43 ms at 48 kHz) + hop 512 + worker processing
<1 ms + display throttle ≈66 ms bounds the pipeline well under 150 ms analytically, but a loopback
measurement on real hardware is still required.

### Defects found and fixed during Phase 2 verification

1. Noise-floor tracker learned from the singer's own held note and gated it out → floor now learns only
   from unvoiced frames.
2. DTW required both sequences to start together; singing already in progress before the phrase made
   pitch accuracy silently unmeasured → open-begin subsequence DTW (+ regression test).
3. Re-selecting the same file in the import dialog did nothing → input reset after selection.
4. Melody editor remounted after saving (key included version count) → keyed by analysis.
5. Migration 0003 downgrade ignored FORCE RLS for data cleanup → runs in system context.
6. Algorithm registry must be re-seeded after upgrades (`pnpm db:seed`); the 422 "Unknown algorithm" was
   caught by the E2E journey.

## Unavailable external dependencies

| Dependency | State | Impact |
| --- | --- | --- |
| Docker engine | Not responding (WSL distro stopped) | Compose stack/images still unbuilt |
| Redis | Not installed | Redis Streams backend verified only with fakeredis; default queue is PostgreSQL `SKIP LOCKED` |
| FFmpeg binary | Not installed | Not needed: PyAV bundles FFmpeg libraries (decoders: PCM, MP3, AAC/M4A, FLAC, Vorbis, Opus) |
| Supabase / Cloudflare / GitHub Actions | Not configured | Verified only with local tokens / not executed |
| Physical microphone, Safari/iOS, Firefox | Not available | Manual checklist in HANDOFF.md |
| Source-separation / neural pitch models | None bundled (licence + necessity) | Reports state separation is unavailable |
| Physical kebero, tsenatsil, begena, krar | Not available | Phase 3 detectors validated on synthetic signals only; protocol in `docs/INSTRUMENT_VALIDATION.md` |
| Real recordings & singers | None | All accuracy claims are synthetic; real-world validation pending |

## Known limitations (Phase 2)

- Real-world singing accuracy, leakage detection with real speakers, and quality thresholds are unvalidated.
- Scores are computed client-side with open deterministic code; server re-scoring is planned.
- Texture classification (mono/poly) and hum detection are heuristics.
- WSOLA artefacts grow beyond ±6 semitones and outside 0.5–1.25× speed.
- Resumable uploads and vocal separation are not implemented; GPU setting has no GPU provider behind it.
- Amharic strings remain a draft pending native review; Phase 2 Amharic added likewise.
- Personal melody approval is not an instructor review; nothing here is verified liturgical content.

---

## Phase 1 (retained summary)

Foundation verified 2026-11-25: 106 Vitest, 36 pytest unit, 7 integration, 10 Playwright tests;
32-table schema with RLS and immutability triggers; fixes for audit/RLS RETURNING, readiness timeouts,
StrictMode focus, and non-superuser DB role. See git history (`901ff1f`).
