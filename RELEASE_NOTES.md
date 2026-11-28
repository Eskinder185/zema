# Release notes

## 0.5.0-rc.1 — release candidate (2026-11-28) — **not released**

> This is a **label for the current state of the working tree**. No git tag exists, nothing was pushed or published, no images were
> built and nothing is deployed. It is suitable for a controlled staging deployment **after the owner authorises one**; it is not
> ready for public release (`docs/PRODUCTION_READINESS.md`).

### What the platform does

Five academies — **Mezmur** (singing), **Kebero**, **Tsenatsil**, **Begena**, **Krar** — with live, on-device microphone analysis,
deterministic versioned scoring that refuses to score unclear sound, voice-range discovery that never classifies a voice definitively,
instrument calibration and tuning profiles, imports with a reference-melody editor, a practice planner and spaced review, progress,
achievements, lyrics (Ge'ez/Amharic aware search), instructor sharing and assignments, a permissioned content workflow, offline use
(PWA), English and Amharic, and an optional AI helper that is never required. No paid service is needed.

### New in this candidate (Phase 5)

* **Security:** API hardening middleware (request ids, security headers + HSTS, body limits, rate limits, failed-auth lockout, restrictive
  CORS), strict web CSP from a single source, SSRF-safe AI proxy (Phase 4) re-verified, authorisation inventory and two-user isolation
  tests, secret scanning, dependency audits, third-party notices.
* **Privacy:** per-item and account deletion, configurable automatic retention, export, draft privacy policy and terms (for legal review).
* **Operations:** structured logs with correlation ids, an administrator Operations page with alert thresholds, worker heartbeats, health
  probes, backup/restore/deploy/rollback scripts, runbooks, hardened production Compose, Caddy HTTPS, optional outbound-only GPU worker.
* **Quality:** cross-engine smoke tests (Chromium, Firefox, WebKit), 320–1440 px layout checks, WCAG 2.2 AA axe scan of 18 pages,
  failure/recovery journeys, long-session resource benchmark, readiness matrix.
* **Docs:** quick start, developer/user/instructor guides, import and calibration guides, environment reference, CI/CD, deployment,
  troubleshooting, reports and checklists.
* **Migration 0005:** worker heartbeats, recording retention preference, content deletion policy.

### Upgrade notes

Run `pnpm db:migrate && pnpm db:seed` (head 0005). New optional settings: `ZEMA_RATE_LIMIT_ENABLED`, `ZEMA_TRUSTED_PROXY`,
`ZEMA_MAX_JSON_BODY_KB`, `ZEMA_LOG_FORMAT`, `ZEMA_LOG_LEVEL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (see `docs/ENVIRONMENT.md`).
Staging/production refuse to start with dev auth enabled, missing secrets, wildcard CORS or default database credentials.

### Known limitations (summary — full list in `docs/KNOWN_LIMITATIONS.md`)

* **Audio accuracy is validated only with synthetic signals.** No claim is made for real voices or physical instruments; no phone,
  Bluetooth or Safari/iOS audio testing; acoustic latency not measured.
* No lessons, repertoire, lyrics or traditional patterns ship; Yaredic modes are undefined pending experts; Amharic strings and
  curriculum await review.
* Container images, Compose stack, CI/CD workflows, hosted sign-in (Supabase) and the S3/R2 adapter have **never been run against the real
  thing**.
* Rate limiter is per process. Privacy policy/terms are drafts; no software licence chosen; no independent security review.

### Verification

See `CHECKPOINT.md` (Phase 5 section) for commands and counts: 311 Vitest, 69 pytest unit, 41 integration, 66 Playwright (Chromium) plus
20 Firefox/WebKit smoke, plus type/lint/build/audit/restore-drill gates.

## Earlier phases

Phases 1–4 are recorded in `CHECKPOINT.md` and the git history (`5978401`, `0684402`, `8ba97c7`, `5091072`, `bc8ba76`, …).
