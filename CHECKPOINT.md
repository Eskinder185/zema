# Checkpoint

Latest verified checkpoint: **Phase 5 — Production engineering, security, QA and release preparation** (2026-11-28).
Environment: Windows 11 Home, Node 22.18, pnpm 10.15, Python 3.13 (uv 0.13.6), PostgreSQL 17.9 (local
cluster via `pnpm db:local`), Google Chrome 158, Playwright 1.65.1 (Firefox 159, WebKit 27.2). Docker engine and Redis
were unavailable. Nothing has been pushed, tagged, deployed or released.

Software release status: **release candidate `0.5.0-rc.1` (label only) for a controlled staging deployment; not ready for public
release.** See "Release status and honest blockers" below and `docs/PRODUCTION_READINESS.md`.

**E2E note:** the dev build is served on port **5273** (`ZEMA_E2E_WEB_PORT`, with a wrong-app guard); PWA tests use a
production build served by `vite preview` on **4273** (`ZEMA_E2E_PREVIEW_PORT`).

---

## Phase 5 — production engineering, security, QA and release preparation — verified results (2026-11-28)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript types + mypy (59 files) | `pnpm typecheck` | ✅ |
| ESLint + ruff (check + format) + registry + i18n keys | `pnpm lint` | ✅ registry 112 requirements (94 implemented, 16 partial, 1 pending), 28 routes cross-checked |
| Frontend/unit tests | `pnpm test:web` | ✅ 311 passed (14 files; 6 new hosted-auth client tests with mocked fetch) |
| Python unit tests | `pnpm test:py` | ✅ 69 passed |
| Integration (PostgreSQL 17, non-superuser role, forced RLS) | `pnpm test:integration` | ✅ 41 passed (13 new in `test_phase5_integration.py`) |
| Migrations | `alembic upgrade head` / `alembic check` / downgrade+upgrade | ✅ head **0005**, no drift |
| API contracts | `node scripts/generate-contracts.mjs --check` | ✅ regenerated and up to date |
| Production build | `pnpm build` | ✅ initial JS 263 kB (82.9 kB gzip) |
| End-to-end, Chromium (desktop + Pixel 7 viewport, PWA on a production build, CSP, axe WCAG 2.2 AA tags on 18 pages × 2) | `pnpm test:e2e` | ✅ 66 passed (7.8 min) |
| Cross-engine smoke | `ZEMA_BROWSER_MATRIX=1 playwright test tests/e2e/browsers.spec.ts --project=firefox --project=webkit` | ✅ Firefox 159 10/10, WebKit 27.2 10/10 (Windows WebKit: no Web Audio → graceful-failure path only) |
| Long-session resource benchmark (synthetic input) | part of `pnpm test:e2e` | ✅ 12 start/stop cycles leak-free; 90 s: heap +0.7 MB, 1 long task (53 ms), frame gap p95 6 ms — `docs/benchmarks/system-benchmark.md` |
| Secret scan | `node scripts/scan-secrets.mjs` | ✅ clean over 468 files (tracked + untracked, excluding ignored) |
| Dependency audit (pnpm + pip-audit) | `node scripts/audit-deps.mjs` | ✅ no vulnerabilities (2 workspace-name false positives from `pnpm audit`, documented) |
| Third-party notices / readiness matrix not stale | `gen-notices.mjs --check`, `gen-readiness.mjs --check` | ✅ |
| Backup → restore drill (local dev cluster) | `node scripts/backup-drill.mjs` | ✅ 17 checks (row counts, revision, forced RLS on 29 tables, 47 policies, workflow trigger, role cannot bypass RLS) |
| Compose files | `docker compose config -q` (both files) | ✅ syntax only — **images never built, stack never run (no Docker engine)** |
| `pnpm bench:audio` | — | not re-run: no audio algorithm changed; Phase 2–4 synthetic numbers stand (`docs/AUDIO_BENCHMARK_REPORT.md`) |

### What Phase 5 added

* **API hardening** (`middleware.py`, `ratelimit.py`, `observability.py`): request ids, security headers + HSTS (non-dev), 1 MB body limit
  for non-uploads, cost-based sliding-window rate limits per principal, failed-auth lockout, restrictive CORS, generic 500s, sanitised
  JSON access logs, in-process metrics (p95, error rate, top routes).
* **Privacy and data ownership** (`privacy.py`, `routers/me.py`, `PrivacyPanel`): per-item deletion, configurable retention (worker purge
  hourly), account deletion that removes personal data and anonymises the account row, export (existing), draft policy and terms.
* **Operations** (`routers/admin.py`, `OperationsPage`, worker heartbeat, migration 0005): alerts with thresholds, worker/queue/storage status.
* **Web security**: strict CSP and headers from one source (`security-headers.mjs`) for Vite preview, `_headers` and nginx; no inline
  scripts; graceful unsupported-browser handling for Web Audio; expired-session and API-outage states; Supabase email/password client.
* **Infrastructure and delivery assets** (all unexecuted): non-root/read-only Dockerfiles, hardened production Compose, Caddy HTTPS,
  outbound-only GPU worker profile, backup/restore/deploy/rollback scripts, three GitHub workflows with SHA-pinned actions and
  environment approvals, runbooks.
* **Documentation set**: quick start, developer/user/instructor guides, audio import and instrument calibration guides, environment
  reference, security architecture, CI/CD, deployment, troubleshooting, benchmark/accessibility/browser reports, real-device checklist,
  content rights register, known limitations, production readiness report, release notes.

### Defects found and fixed during Phase 5

1. `new AudioContext` unguarded: browsers without Web Audio crashed practice → `createAudioContext()` with a clear, announced error.
2. Rate-limiter bug: `now or time()` treated `0.0` as missing (falsy-zero) → explicit `None` check, tested.
3. Account deletion left unpublished content (no DELETE policy) → `content_items_delete` system policy in migration 0005.
4. Collection `PUT` with an id owned by another user returned 500 → 409 (cross-user isolation test).
5. Imports page showed nothing when the API failed → load-failed alert with retry.
6. Playwright config: `permissions`/`channel` crashed Firefox → per-project settings; `launchOptions` inside `describe` → split spec.
7. Route authorisation inventory initially tripped the failed-auth lockout → limiter disabled for that test (lockout has its own test).
8. Secret scan covered only tracked files → now also untracked, non-ignored files.

### Release status and honest blockers

**Software: release candidate for controlled staging. Public release: blocked** (`docs/PRODUCTION_READINESS.md`, `docs/KNOWN_LIMITATIONS.md`):

* *Evidence:* all audio results are synthetic; no recorded-reference or live-user data; no physical phones, instruments, Bluetooth or
  acoustic loopback; Safari/iOS audio unverified; screen readers unverified.
* *Never executed:* Docker image builds and Compose stack, CI/CD workflows (no remote), hosted sign-in against a real Supabase project,
  S3/R2 against a real bucket, GPU worker.
* *Human/legal:* instructor review of curriculum/exercises; native-speaker review of Amharic; Yaredic modes need experts; privacy policy
  and terms are unreviewed drafts; no software licence chosen; no independent security review.
* *Design limits:* rate limiter is per process; chords/polyphony not detected; no source separation.

No git tag, release, remote, deployment or push exists or was made.

---

## Phase 4 — verified results (retained)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript types + mypy (54 files) | `pnpm typecheck` | ✅ |
| ESLint + ruff + registry + i18n keys | `pnpm lint` | ✅ registry 102 requirements (87 implemented, 13 partial, 1 pending), 27 routes cross-checked |
| Frontend/unit tests | `pnpm test:web` | ✅ 304 passed (audio-engine 91, music-engine 136, i18n 17, ui 4, web 56) |
| Python unit tests | `pnpm test:py` | ✅ 67 passed |
| Integration (PostgreSQL, non-superuser role) | `pnpm test:integration` | ✅ 28 passed (14 new: roles, workflow, DB bypass attempts, sharing, studio, AI) |
| End-to-end (Chrome desktop + Pixel 7 viewport, incl. PWA on a production build) | `pnpm test:e2e` | ✅ 46 passed (5.0 min) |
| Production build | `pnpm build` | ✅ initial JS 262 kB (82.6 kB gzip) |
| Model ↔ migration drift | `alembic check` | ✅ none (head 0004; downgrade/upgrade round trip verified) |
| API contracts | `generate-contracts --check` | ✅ up to date |

Phase 1–3 suites all still pass inside these totals. `pnpm bench:audio` was not re-run: no audio algorithm changed in Phase 4
(Phase 3 benchmark numbers stand).

### Requirement evidence

| Brief item | What exists | Evidence |
| --- | --- | --- |
| Learner profile | Language, experience per academy, comfortable range (Voice Discovery), objectives, daily minutes, learning style, favourites, repertoire, track, recent practice, recurring measured difficulties | `phase4.test.tsx`, E2E guest journey |
| Competency curriculum | 44 original competencies, prerequisites, lesson versions, manifest hash, level "courses", manual and instructor confirmation, nothing locked | `learning.test.ts` (validity, cycles, no-lock, insufficient evidence, manual/instructor), E2E |
| Daily planner | 5/10/15/20/30 min, warm-up or tuning/pulse preparation, ear training, technique, spaced review, own repertoire, independent performance, review; skip/replace; deterministic | `learning.test.ts`, `phase4.test.tsx`, E2E |
| Spaced repetition | Leitner 1/2/4/8/16/32 days for exercises and phrases from recorded attempts only | `learning.test.ts` |
| Mezmur Library | Ethiopic-normalised fuzzy search (titles, lyrics, performer, themes, alternates), filters, favourites, collections, recents, approved content | `library.test.ts`, E2E (publish → learner finds it by a spelling variant) |
| My Studio | Batch upload with bounded concurrency, in-app recording, metadata, lyrics editor, collections/playlists, personal-data export, deletion, background-job tracking | Phase 2 E2E + `phase4-collab` (lyrics, deletion), account export test |
| Lyrics editor | Parallel original/translation/transliteration, manual alignment, playback highlight, sections and repeats, undo/redo, history, LRC/SRT/WebVTT in/out, NFC and bidi/control-character rejection | `library.test.ts`, API test, E2E |
| Coaching | 19 rules with traceable inputs, priority, confidence and compatible-config trend; what/where/why/how | `learning.test.ts`, `phase4.test.tsx`, E2E (advanced mode shows inputs) |
| Optional AI | Off by default; local model (browser) or server-side OpenAI-compatible provider; discover → select → test → save; consent; encrypted keys; SSRF guards; sanitised output; works fully without AI | `test_phase4_integration.py` (fake provider, secrecy, redirects, rebinding), `test_unit_phase4.py`, `phase4-ai.spec.ts` |
| Progress Center | Calendar, totals (recorded durations only), weekly summary, goals, per-academy, trends per scoring configuration, personal bests, before/after, difficult phrases, recurring difficulties, achievements, no streaks | `learning.test.ts`, `phase4.test.tsx`, E2E |
| Roles and workflow | learner/instructor/content-editor/reviewer/admin; eight states; versions; technical/content/rights/audio reviews; scheduling; archive; audit; separation of duties; enforced by API **and** DB trigger/RLS | `test_phase4_integration.py` (incl. direct-SQL bypass attempts), E2E four-role workflow |
| Instructor sharing | Per-item, per-instructor, revocable; timestamped annotations; assignments; shared recordings stream via signed URLs re-checked per fetch | `test_phase4_integration.py`, E2E (including revocation) |
| PWA / offline | Manifest + icons, build-stamped service worker, offline app shell and practice, outbox + sync, update flow, install prompt, storage panel, shared-device guard | `pwa.spec.ts` (production build) |
| Accessibility | Axe (WCAG 2.0/2.1 A+AA) clean on 13 pages at desktop and phone width; no horizontal overflow; labelled controls; text alternatives for trends; basic/advanced modes; undo; confirmations | `phase4.spec.ts` |

Content audit (brief §15): 98 of the 100 original technique exercises belong to a competency with a stated objective,
instructions on the exercise page, interactive practice, scored or manual completion and `generic-technique` provenance.
The other two (`breath-plan`, `gentle-register`) are explicitly guided-only warm-ups with no assessment. No mezmur,
lyric, recording or traditional pattern ships; `TRADITIONAL_COLLECTION` and the published library are empty.

### Defects found and fixed during Phase 4 verification

1. Routes for eight new pages were not registered (silent fall-through to "Page not found") — caught by unit tests.
2. Shell: the brand link's `aria-label` did not contain its visible text (WCAG 2.5.3) — axe, every page.
3. Race on first sign-in: parallel `/me` calls both tried to create the user and one failed with a unique violation → provisioning retries.
4. A transition by an account that RLS forbids to update silently changed zero rows yet returned 200 and logged a phantom event → now 403 (+ regression test).
5. Migration downgrade could not delete `reviewer` roles under FORCE RLS → cleanup runs in system context.
6. Service worker cache misses offline because cached responses carry `Vary: Origin` → lookups use `ignoreVary`.
7. Guest sessions made authenticated calls (instructor inbox, library item detail) → gated on sign-in; public detail endpoint used.
8. Several test-selector and lint issues (setState in effect, label association, control characters in regexes).

## Production blockers and open items (Phase 4)

* **Content review:** no traditional pattern, tuning, mezmur, lyric or lesson has been reviewed by an instructor. Amharic strings
  (all phases) are drafts pending native review (including Phase 4's coaching and lesson text).
* **Approved content is not yet consumed everywhere:** published `mezmur` items appear in the Library (text and metadata);
  published patterns, tunings, courses and packages exist in the workflow but are not yet loaded into academies, the
  curriculum or the practice studio, and published items carry no rights-cleared reference audio.
* **Not built:** resumable uploads (not justified at the 50 MB limit); instructor-side competency confirmation UI; demonstration
  media upload and visual melody/pattern editors in the content workspace (bodies are validated JSON); a range filter in
  the library list (range shows on the song page); a lyrics view on the song page itself (the editor shows synchronised lyrics);
  speech recognition (deliberately absent); a directory or messaging for instructors (deliberately absent).
* **Unvalidated:** coaching thresholds, mastery thresholds (70) and spaced-repetition intervals have not been tested on real
  learners; AI paths were tested only against local fakes; PWA install/offline verified in Chrome only (not Safari/iOS/Firefox);
  accessibility verified by axe only — a manual keyboard and screen-reader audit is still required.
* **Phase 5 scope remains:** security review/threat model, load and soak tests, backups, observability, CI hardening,
  deployment and release evidence, cross-browser/device matrix, privacy policy and data-deletion workflow for accounts.

---

## Phase 3 — verified results (retained)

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
