# Production readiness report

Date: 2026-11-28 · Candidate: `0.5.0-rc.1` (**a label only — no git tag, release or deployment exists**).

## Verdict

**The software is a release candidate for a controlled staging deployment. It is not ready for public release.**

Software gates (tests, static analysis, migrations, security tests, build) pass locally — see `CHECKPOINT.md` for the exact
commands and counts. But the evidence has hard limits that no amount of local testing removes, and several items need people
or services that do not exist yet. Readiness is therefore reported in three separate parts and must not be merged into one
"percent complete".

### 1. Software readiness (engineering evidence)

| Gate | Status | Evidence |
| --- | --- | --- |
| Type checks, lint, formatting (TS, Python, registry, i18n parity) | Pass | `CHECKPOINT.md` Phase 5 |
| Unit tests (Vitest, pytest) | Pass | `CHECKPOINT.md` |
| Integration tests on PostgreSQL 17 with a non-superuser role and forced RLS (incl. two-user isolation, route auth inventory, rate limits, account deletion, retention) | Pass | `CHECKPOINT.md` |
| Migrations up / `alembic check` (no drift) / down / up | Pass (head 0005) | `CHECKPOINT.md` |
| End-to-end (Chromium, fake capture device): journeys, failure and recovery paths, offline/PWA, CSP, axe WCAG 2.2 AA tags on 18 pages × desktop/phone | Pass | `CHECKPOINT.md` |
| Cross-engine smoke (Firefox 159, WebKit 27.2) | Pass 10/10 each (WebKit on Windows has no Web Audio: only the graceful path tested) | `BROWSER_COMPATIBILITY.md` |
| Long-session resource benchmark (synthetic input, Chromium) | Pass | `docs/benchmarks/system-benchmark.md` |
| Secret scan, dependency audit (pnpm + pip-audit), notices up to date | Pass | `CHECKPOINT.md` |
| Backup/restore drill on a local PostgreSQL cluster | Pass (17 checks) | `runbooks/BACKUP_RESTORE.md` |
| Container images build; production Compose runs | **Not verified** (no Docker engine) — only `docker compose config` validated | `DEPLOYMENT.md` |
| CI/CD workflows execute | **Not verified** (no remote) | `CI_CD.md` |
| Hosted sign-in against a real Supabase project; S3/R2 against a real bucket | **Not verified** | `KNOWN_LIMITATIONS.md` |

### 2. Evidence for musical accuracy

Everything is **synthetic**. There are no recorded-reference datasets and no live-user measurements, so *no accuracy claim is made for
real voices or any physical instrument* (`AUDIO_BENCHMARK_REPORT.md`, `INSTRUMENT_VALIDATION.md`). Acoustic latency, phones, Bluetooth,
Safari/iOS audio and accessibility with assistive technology are unverified (`REAL_DEVICE_CHECKLIST.md`, `ACCESSIBILITY_REPORT.md`).

### 3. Content and legal readiness

No lessons, repertoire, lyrics or reference recordings ship. Curriculum/exercise text awaits instructor review; Amharic strings await
native-speaker review; the Yaredic modes are intentionally undefined pending experts. Privacy policy and terms are drafts for legal
review; no software licence has been chosen (`package.json` says `UNLICENSED`); no third-party security review has taken place.

## Blockers for public release

1. Owner decisions: create the remote repository, choose a software licence, choose hosting.
2. Legal review of `PRIVACY_POLICY_DRAFT.md` and `TERMS_DRAFT.md` for the target jurisdictions (including minimum age).
3. A real staging deployment: build images, run the Compose stack, exercise `deploy.yml`, hosted sign-in and R2 — and fix what breaks.
4. Real-device and real-instrument validation (checklists above), with an instructor present; publish the results next to the synthetic ones.
5. Instructor review of curriculum/exercises and native-speaker review of Amharic; define Yaredic modes with experts before enabling them.
6. A screen-reader/keyboard accessibility audit by people, and remediation.
7. An independent security review or penetration test before handling real users' recordings at scale.

## What may be done now

Run it locally; deploy to a private staging server for the owner and invited testers **after the owner authorises it**; collect
real-world measurements with consent; do not market accuracy or traditional-authenticity claims.

## Requirement matrix

Generated from `docs/feature-registry.json` by `node scripts/gen-readiness.mjs` (`--check` fails when stale). Classification is
conservative: a requirement counts as *fully verified* only if it has registered tests, no known limitation of the kinds listed above,
and no dependence on an external service, hardware or human review.

<!-- GENERATED:BEGIN (scripts/gen-readiness.mjs) -->

| Classification | Requirements |
| --- | --- |
| Fully implemented and verified | 72 |
| Implemented but insufficiently verified | 21 |
| Partially implemented | 8 |
| Blocked by an external dependency | 6 |
| Awaiting human content review | 5 |
| **Total** | **112** |

| ID | Requirement | Phase | Classification | Implementation | Tests | Limitation / evidence note | Release eligibility |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FND-001 | Reproducible monorepo (pnpm + uv workspaces, lockfiles) | 1 | Fully implemented and verified | 5 files | 1 |  | Eligible |
| FND-002 | Continuous integration (lint, types, unit, integration, e2e, contract drift) | 1 | Implemented but insufficiently verified | 1 files | 0 | No dedicated automated test is registered | Eligible with documented limitation |
| FND-003 | Cross-platform developer scripts | 1 | Implemented but insufficiently verified | 5 files | 0 | No dedicated automated test is registered | Eligible with documented limitation |
| ARC-001 | Shared audio architecture interfaces (analysers, scorers, sync, jobs) | 1 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| AUD-TB-001 | Documented audio timebase (sample clock authoritative) | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| AUD-CAP-001 | Capability detection (secure context, worklet, recorder, permissions, iOS/mobile) | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| AUD-MIC-001 | Microphone acquisition, lifecycle and automatic release | 1 | Implemented but insufficiently verified | 2 files | 3 | Chrome fake capture device only; no physical microphones, Bluetooth or phones | Eligible as software; accuracy claims withheld |
| AUD-DEV-001 | Device enumeration, selection, hot-plug, Bluetooth heuristics | 1 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| AUD-LVL-001 | Level metering, waveform and spectrum canvas visualisations | 1 | Fully implemented and verified | 3 files | 3 |  | Eligible |
| AUD-QC-001 | Two-phase microphone quality check | 1 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| AUD-REC-001 | Local test recording and playback | 1 | Implemented but insufficiently verified | 2 files | 0 | No dedicated automated test is registered | Eligible with documented limitation |
| AUD-PITCH-001 | YIN pitch estimation (browser) and pYIN (server) | 1 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| AUD-RS-001 | Sample-rate conversion and FFT utilities | 1 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| AUD-LAT-001 | Browser-reported latency estimate | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| AUD-LAT-002 | Active click-train latency calibration | 2 | Implemented but insufficiently verified | 2 files | 1 | Reported and click-calibrated latency; no acoustic loopback rig | Eligible as software; accuracy claims withheld |
| MUS-001 | Pitch theory utilities (Hz/MIDI/cents) | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| MUS-002 | Ethiopian modes: qenet approximations; liturgical modes pending expert definition | 1 | Awaiting human content review | 1 files | 1 | Liturgical modes need expert definition | Software eligible; content not publishable |
| MUS-003 | Guarded vocal range estimation (never a definitive classification) | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| MUS-004 | Versioned deterministic scoring (pitch accuracy, onset timing) | 1 | Fully implemented and verified | 1 files | 1 | See limitations | Eligible with documented limitations |
| UX-NAV-001 | Complete route map with honest status labels | 1 | Fully implemented and verified | 3 files | 2 |  | Eligible |
| UX-SHELL-001 | Desktop shell with grouped sidebar | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| UX-SHELL-002 | Mobile shell with bottom navigation and More sheet | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| UX-THEME-001 | Design tokens, light/dark/system themes, high contrast | 1 | Fully implemented and verified | 3 files | 1 | See limitations | Eligible with documented limitations |
| UX-A11Y-001 | Accessibility: keyboard, skip link, focus management, reduced motion, larger text | 1 | Fully implemented and verified | 3 files | 2 | See limitations | Eligible with documented limitations |
| I18N-001 | English/Amharic switching with key parity | 1 | Fully implemented and verified | 3 files | 3 |  | Eligible |
| I18N-002 | Native-speaker review of Amharic strings | 1 | Awaiting human content review | 1 files | 0 | Native-speaker review of Amharic strings | Software eligible; content not publishable |
| I18N-003 | Ethiopic fonts (OFL) and Ge'ez text utilities | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| ONB-001 | Onboarding: language, experience, goals, academy, accessibility, microphone | 1 | Fully implemented and verified | 2 files | 2 |  | Eligible |
| ONB-002 | Guest practice without registration (local profile) | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| ACAD-001 | Five independent academy foundations | 1 | Awaiting human content review | 2 files | 2 | Curriculum content awaits instructor review | Software eligible; content not publishable |
| LRN-PATH-001 | Learning pathways per academy: levels, competencies, course completion, nothing locked | 4 | Fully implemented and verified | 3 files | 5 | See limitations | Eligible with documented limitations |
| VOICE-001 | Voice Discovery flow foundation (environment check live) | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| VOICE-002 | Voice Discovery assessment: observed vs comfortable range, matching, stability, provisional types | 2 | Fully implemented and verified | 3 files | 3 | See limitations | Eligible with documented limitations |
| API-001 | Health, readiness and UI status endpoints | 1 | Fully implemented and verified | 1 files | 2 |  | Eligible |
| AUTH-001 | Isolated local development authentication | 1 | Fully implemented and verified | 3 files | 2 |  | Eligible |
| AUTH-002 | Supabase hosted accounts | 1 | Blocked by an external dependency | 3 files | 2 | Supabase project and credentials needed (JWT verification and the email/password client are unit-tested with mocks; never exercised against a live project) | Not eligible until the dependency exists |
| API-003 | User preferences persistence | 1 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| API-004 | Academy catalog API | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| DB-001 | Versioned schema migrations for all Phase-1 entities | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| DB-002 | Row-level security and immutability of historic results | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| DB-003 | Idempotent catalog seed and algorithm registry | 1 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| JOB-001 | Durable Redis Streams job queue and worker | 1 | Implemented but insufficiently verified | 3 files | 2 | Redis backend verified with a fake only; Postgres queue verified for real | Eligible as software; accuracy claims withheld |
| JOB-002 | Synthetic audio self-test job (real pYIN) | 1 | Fully implemented and verified | 1 files | 2 |  | Eligible |
| STO-001 | Media storage abstraction (local + S3/R2) | 1 | Blocked by an external dependency | 1 files | 1 | S3/R2 adapter untested against a real bucket | Not eligible until the dependency exists |
| CON-001 | Generated TypeScript API contracts with drift check | 1 | Implemented but insufficiently verified | 2 files | 0 | No dedicated automated test is registered | Eligible with documented limitation |
| DEP-001 | Docker Compose local stack and production images | 1 | Blocked by an external dependency | 2 files | 0 | Docker engine unavailable: images were not built; compose files only validated with `docker compose config` | Not eligible until the dependency exists |
| DEP-002 | Cloudflare Pages + R2 deployment adapters | 1 | Blocked by an external dependency | 3 files | 0 | No Cloudflare account/credentials: deployment adapter unexercised | Not eligible until the dependency exists |
| WARM-001 | Deterministic personalised daily warm-up | 2 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| STUDIO-001 | Singing studio: shared-clock playback, count-in, lyrics, phrase loop/retry/skip, recording, assessments | 2 | Implemented but insufficiently verified | 2 files | 2 | Synthetic fixtures; no real singing recordings | Eligible as software; accuracy claims withheld |
| TUNER-001 | Tuner: chromatic and qenet-aware, confidence-gated | 2 | Partially implemented | 1 files | 1 | Per-string instrument tuning profiles arrive with the instrument academies (Phase 3). | Eligible only with the limitation shown |
| LIB-001 | Mezmur Library: Ethiopic-normalised search, filters, approved content, recently practised | 4 | Fully implemented and verified | 3 files | 5 | See limitations | Eligible with documented limitations |
| IMP-001 | Mezmur Import Studio: drag-drop, multi-file, mic recording, progress, cancel/retry, duplicates, link-only items | 2 | Fully implemented and verified | 3 files | 2 | See limitations | Eligible with documented limitations |
| FAV-001 | Favourites, collections and practice playlists | 4 | Fully implemented and verified | 3 files | 3 | See limitations | Eligible with documented limitations |
| RHY-001 | Rhythm Studio (see instrument academies and Ensemble Studio) | 3 | Partially implemented | 1 files | 0 |  | Eligible only with the limitation shown |
| HIST-001 | Progress Center: calendar, totals, per-academy progress, trends by compatible configuration, personal bests, before/after, weekly summary, goals | 4 | Fully implemented and verified | 2 files | 5 | See limitations | Eligible with documented limitations |
| ACH-001 | Achievements derived from real records (no streaks) | 4 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| INS-001 | Instructor workspace: inbox, timestamped feedback, assignments | 4 | Fully implemented and verified | 2 files | 6 | See limitations | Eligible with documented limitations |
| CMS-001 | Content workflow with eight states, versions, reviews, scheduling, archive and audit | 4 | Fully implemented and verified | 2 files | 5 | See limitations | Eligible with documented limitations |
| RT-001 | Off-main-thread real-time pitch tracking (worklet ring buffer → MessageChannel → Web Worker) | 2 | Implemented but insufficiently verified | 3 files | 2 | Synthetic signals and analytic latency bound; no loopback measurement | Eligible as software; accuracy claims withheld |
| AUD-MPM-001 | McLeod pitch method + benchmark vs YIN (MPM default) | 2 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| AUD-PITCH-002 | Tracker: decimation, hysteresis voicing, adaptive noise gate, octave mitigation, median smoothing | 2 | Implemented but insufficiently verified | 3 files | 2 | Synthetic tones, vibrato and noise; no recorded voices | Eligible as software; accuracy claims withheld |
| AUD-ONSET-001 | Spectral-flux + energy onset detection | 2 | Implemented but insufficiently verified | 1 files | 1 | Synthetic percussion; no physical instruments | Eligible as software; accuracy claims withheld |
| EX-001 | Exercise engine: 20 original technique exercises, learn/listen/imitate/assess modes, personalised tonic | 2 | Fully implemented and verified | 2 files | 2 |  | Eligible |
| SCORE-001 | Confidence-aware vocal scoring (DTW pitch, separate timing, tolerance profiles, insufficient evidence) | 2 | Fully implemented and verified | 2 files | 4 | See limitations | Eligible with documented limitations |
| COACH-001 | Deterministic coaching rule engine with traceable inputs, trend and priority | 4 | Implemented but insufficiently verified | 2 files | 2 | Rule thresholds not tested with real learners | Eligible as software; accuracy claims withheld |
| LEAK-001 | Reference-leakage detection and listen-then-sing assessment | 2 | Implemented but insufficiently verified | 2 files | 2 | Synthetic leakage only; real speaker/room paths untested | Eligible as software; accuracy claims withheld |
| ADAPT-001 | Song adaptation: transposition (manual/suggested), octave, speed with preserved pitch, liturgical lock | 2 | Fully implemented and verified | 3 files | 2 | See limitations | Eligible with documented limitations |
| PIPE-001 | Durable reference-analysis pipeline (decode, derivative, quality, texture, pYIN, phrases, rhythm, artifacts) | 2 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| SEP-001 | Optional vocal separation provider | 2 | Blocked by an external dependency | 1 files | 0 | No separation model bundled (licence and necessity) | Not eligible until the dependency exists |
| GPU-001 | Optional NVIDIA GPU worker configuration | 2 | Blocked by an external dependency | 1 files | 0 | No GPU hardware available | Not eligible until the dependency exists |
| EDIT-001 | Reference melody editor: continuous edits, regions, ornaments, flexible timing, lyrics, undo/redo, versions, approval | 2 | Fully implemented and verified | 3 files | 3 | See limitations | Eligible with documented limitations |
| QUEUE-002 | PostgreSQL SKIP LOCKED queue, process isolation, timeouts, backoff, dead-letter, stale recovery, cancellation | 2 | Fully implemented and verified | 3 files | 1 |  | Eligible |
| MEDIA-001 | Short-lived HMAC-signed media URLs with Range streaming | 2 | Fully implemented and verified | 2 files | 1 |  | Eligible |
| BENCH-001 | Reproducible audio benchmark harness (browser + reference pipeline) | 2 | Implemented but insufficiently verified | 2 files | 0 | Synthetic benchmark | Eligible as software; accuracy claims withheld |
| INST-001 | Instrument academies (kebero, tsenatsil, begena, krar): pathway, 20 technique exercises each, virtual play, microphone practice, scoring, progress | 3 | Partially implemented | 3 files | 3 | All exercises are original GENERIC technique content; no reviewed traditional repertoire exists (collection empty by design). | Eligible only with the limitation shown |
| INST-ENG-001 | Shared instrument event model, one-to-one DP matching and event scoring plugin zema.event-match@1.0.0 | 3 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| INST-COACH-001 | Deterministic instrument coaching from measured findings | 3 | Fully implemented and verified | 1 files | 1 |  | Eligible |
| INST-PERC-001 | Percussion strike detection, calibration classifier with timing-only fallback | 3 | Implemented but insufficiently verified | 2 files | 2 | Synthetic strikes; head classification unverified on a real kebero | Eligible as software; accuracy claims withheld |
| INST-SHAKE-001 | Tsenatsil shake-burst grouping and optional permissioned device-motion input | 3 | Implemented but insufficiently verified | 2 files | 2 | Synthetic shakes; device motion untested on hardware | Eligible as software; accuracy claims withheld |
| INST-STR-001 | Harmonic-aware plucked-string pitch with confidence gating and octave-ambiguity reporting | 3 | Implemented but insufficiently verified | 2 files | 2 | Synthetic plucks; real begena/krar strings unverified, chords unsupported | Eligible as software; accuracy claims withheld |
| INST-TUNE-001 | User-defined per-string tuning profiles (cents above tonic, tolerance, review status), import/export, qenet templates | 3 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| INST-SYN-001 | Original synthesized practice sounds (clearly labelled) and licensed-sample import workflow | 3 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| INST-AUTH-001 | Pattern editor, draft packages, validated import/export (always unverified drafts) | 3 | Awaiting human content review | 2 files | 2 | Imported/authored patterns are unverified drafts until reviewed | Software eligible; content not publishable |
| SRC-001 | Source registry with explicit verification classes | 3 | Awaiting human content review | 2 files | 1 | Sources are secondary and unverified | Software eligible; content not publishable |
| ENS-001 | Ensemble Studio: separate tracks, mixer, count-in, loop, context guards, exportable config | 3 | Partially implemented | 1 files | 1 | Single-player practice aid; imported vocal reference plays at original tempo (not stretched). | Eligible only with the limitation shown |
| BENCH-002 | Instrument benchmark harness (synthetic percussion, shakes, plucks) | 3 | Implemented but insufficiently verified | 1 files | 0 | Synthetic benchmark | Eligible as software; accuracy claims withheld |
| LRN-CURR-001 | Curriculum manifest: competencies, prerequisites, lesson versions, mastery and course completion | 4 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| LRN-PROFILE-001 | Learner profile: language, experience, range, objectives, minutes, style, favourites, repertoire, track, difficulties | 4 | Fully implemented and verified | 3 files | 1 | See limitations | Eligible with documented limitations |
| PLAN-001 | Deterministic daily practice planner (5/10/15/20/30 min) with skip and replace | 4 | Fully implemented and verified | 2 files | 5 | See limitations | Eligible with documented limitations |
| PLAN-002 | Spaced repetition of difficult exercises and phrases (1/2/4/8/16/32 days) | 4 | Fully implemented and verified | 1 files | 2 | See limitations | Eligible with documented limitations |
| PROG-001 | Compatible-configuration comparison: scores never compared across different scoring setups | 4 | Fully implemented and verified | 2 files | 2 |  | Eligible |
| LIB-002 | Song page: range, suggested personal key, favourites, lyrics editor link, previous attempts, private sharing | 4 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| LYR-001 | Multilingual synchronised lyrics editor with history, undo, LRC/SRT/WebVTT import and export | 4 | Fully implemented and verified | 3 files | 6 | See limitations | Eligible with documented limitations |
| PKG-001 | Portable lesson packages (zema.lesson-package/1) with safe import and export | 4 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |
| SHARE-001 | Private instructor sharing: explicit per-item shares, annotations, assignments, instant revocation | 4 | Fully implemented and verified | 5 files | 6 | See limitations | Eligible with documented limitations |
| RBAC-001 | Roles (learner, instructor, content-editor, reviewer, admin) enforced in API and database | 4 | Fully implemented and verified | 3 files | 5 | See limitations | Eligible with documented limitations |
| CMS-002 | Content workspace UI: create drafts, validate bodies, review, publish, archive, manage roles | 4 | Fully implemented and verified | 1 files | 4 | See limitations | Eligible with documented limitations |
| AI-001 | Optional AI provider setup (local model or server-side OpenAI-compatible provider) with consent | 4 | Implemented but insufficiently verified | 5 files | 7 | Tested against local fakes; no real provider contacted | Eligible as software; accuracy claims withheld |
| AI-002 | AI safety: SSRF-guarded endpoints, encrypted keys, consent, untrusted output sanitised | 4 | Fully implemented and verified | 2 files | 3 | See limitations | Eligible with documented limitations |
| PWA-001 | Installable PWA: manifest, build-generated service worker, offline app shell, update flow | 4 | Implemented but insufficiently verified | 4 files | 1 | Verified in Chrome only (not Safari/iOS/Firefox) | Eligible as software; accuracy claims withheld |
| PWA-002 | Local progress buffering, account synchronisation and storage management | 4 | Fully implemented and verified | 4 files | 2 | See limitations | Eligible with documented limitations |
| A11Y-001 | Accessibility: automated axe checks, text alternatives for trends, basic/advanced modes, undo and confirmations | 4 | Partially implemented | 2 files | 1 | Automated checks do not replace a manual screen-reader and keyboard audit, which has not been performed. | Eligible only with the limitation shown |
| OPS-001 | Administrator operations status (queue, workers, storage, latency, alerts) and structured logs with correlation ids | 5 | Fully implemented and verified | 4 files | 2 | See limitations | Eligible with documented limitations |
| SEC-HDR-001 | HTTP security headers, CSP and restrictive CORS (API and web) | 5 | Fully implemented and verified | 3 files | 2 | See limitations | Eligible with documented limitations |
| SEC-RATE-001 | Cost-based rate limits, failed-authentication lockout and request-size limits | 5 | Fully implemented and verified | 2 files | 2 | See limitations | Eligible with documented limitations |
| SEC-AUTHZ-001 | Route authorisation inventory: every non-public endpoint rejects anonymous callers; two-user isolation tests | 5 | Fully implemented and verified | 1 files | 3 |  | Eligible |
| PRIV-001 | Account deletion, retention of imports, export, private-by-default recordings | 5 | Fully implemented and verified | 4 files | 2 | See limitations | Eligible with documented limitations |
| INFRA-001 | Production containers (non-root, read-only), compose stack, reverse proxy, backups and restore drill | 5 | Partially implemented | 7 files | 1 | Docker engine was unavailable: images were not built or run; compose files validated with `docker compose config` only. The restore drill ran against the local PostgreSQL cluster, not the compose stack. | Eligible only with the limitation shown |
| CI-001 | CI/CD workflows (lint, types, tests, migrations, audits, E2E, containers, release and approval-gated deploy) | 5 | Partially implemented | 3 files | 0 | Workflows were written and YAML-validated but never executed: no remote repository exists. Action SHAs were resolved from tags, not source-audited. | Eligible only with the limitation shown |
| LIC-001 | Third-party notices, content rights register and dependency/secret scanning | 5 | Implemented but insufficiently verified | 5 files | 0 | No dedicated automated test is registered | Eligible with documented limitation |
| BROWSER-001 | Cross-engine smoke tests (Chromium, Firefox, WebKit) and viewport matrix 320–1440 | 5 | Partially implemented | 3 files | 1 | Playwright WebKit on Windows has no Web Audio: microphone paths in Safari are not verified. No physical iOS/Android devices were available. | Eligible only with the limitation shown |
| BENCH-003 | System benchmark: leak-free start/stop cycles, 90 s session responsiveness and heap growth | 5 | Fully implemented and verified | 2 files | 1 | See limitations | Eligible with documented limitations |

<!-- GENERATED:END -->
