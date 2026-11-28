# Security architecture

Status: engineering review by the project's own tests and scans. **No independent penetration test or third-party audit has
been performed.** Treat this document as a description of controls and their evidence, not as a certification.
Vulnerability reporting: see `SECURITY.md`.

## Trust boundaries

```
Browser (untrusted)  ──HTTPS──►  Reverse proxy (Caddy)  ──►  web (nginx, static)
                                        │
                                        └──►  API (FastAPI)  ──►  PostgreSQL (RLS, non-superuser role)
                                                  │                 ▲
                                                  ├──►  Redis queue │
                                                  └──►  Object storage (private) ◄── Worker (isolated child processes)
Optional AI provider (untrusted, user-configured) ◄── API proxy only (endpoint-validated, key encrypted server-side)
```

Everything from the browser, every uploaded file, every package/lyrics/lesson import and every model response is treated as
untrusted data.

## OWASP-oriented review

| Area | Controls | Evidence |
| --- | --- | --- |
| **Broken access control / IDOR** | PostgreSQL row-level security (FORCE) on every user-owned table with a non-superuser application role; ownership checks in handlers; role checks (`roles.py`); instructor access only through an active, item-specific share; a database trigger enforces the content workflow independent of the API | `test_phase4_integration.py` (direct-SQL bypass attempts, separation of duties), `test_phase5_integration.py` (every non-public route rejects anonymous callers — generated from the OpenAPI schema; two-user isolation), `test_integration.py` |
| **Cross-user recording access** | Private by default; media only via HMAC-signed URLs (15 min) bound to the requesting user and re-checked against ownership **or an active share** on every fetch; forged/expired tokens → 403 | integration tests; `phase5.spec.ts` (other learner's UI, API and forged token) |
| **Authentication / sessions** | Supabase JWTs verified (signature, `aud`, `iss`, `exp`); dev identity impossible outside development/test (refused at settings load and per request); failed-authentication lockout (20 per 5 min per credential/IP); expired sessions surface a recovery banner | `test_unit.py`, `test_phase5_integration.py`, `phase5.spec.ts`. **Not verified:** a live Supabase project; the SPA has no hosted sign-in form yet (release blocker, below) |
| **Injection (SQL)** | SQLAlchemy parameter binding throughout; the only dynamic identifiers are fixed constants in migrations and account deletion | code review, `ruff` bandit rules (`S`) clean |
| **XSS** | React escapes by default; no `dangerouslySetInnerHTML`; CSP `script-src 'self'` (no inline, no eval); model output and imported text reduced to plain text and tag-stripped | `phase4-ai.spec.ts`, `pwa.spec.ts` (CSP enforced; injected inline script does not run), `library.test.ts` |
| **CSRF** | No cookie authentication: credentials are explicit `Authorization`/dev headers, CORS is restricted to configured origins without credentials, so cross-site requests carry no ambient authority | `test_cors_is_restrictive` |
| **SSRF** | The AI proxy validates scheme, rejects credentials/queries and private/loopback/link-local/metadata addresses, resolves DNS at connect time and pins the connection to the validated address, never follows redirects, bounds time and size; private endpoints can never be enabled in staging/production | `test_phase4_integration.py` (`test_ai_endpoint_ssrf_guards`, rebinding, redirects), `test_unit_phase4.py` |
| **Unsafe redirects** | The API issues none except the object-store presigned redirect for media (server-generated); the SPA only navigates to its own routes | review |
| **Malicious uploads / path traversal / command injection** | Streaming size limit; magic-byte sniffing (extension and `Content-Type` are ignored); sanitised filenames (basename only, control characters removed); randomised temp names; storage keys validated and confined to the storage root; decoding by PyAV (no shell, no subprocess anywhere in the code base); duration and decoded-size limits; per-job process isolation with a timeout; temp directories removed in `finally` | `test_phase2_integration.py` (invalid, oversized, traversal filename, corrupt audio), `phase5.spec.ts` (invalid and corrupt files) |
| **Unsafe archive extraction** | No archives are accepted: lesson packages are JSON only (size, depth and key/value checks; forbidden keys such as `path`, `url`, `script`, `on*`) | `library.test.ts` (15 attack cases) |
| **Dependency vulnerabilities** | `pnpm audit --prod` (via `scripts/audit-deps.mjs`) and `pip-audit`; lockfiles committed; CI runs both | 2026-11-28: no actionable advisories (two pnpm findings are a workspace-name false positive: see script header) |
| **Secret exposure** | `scripts/scan-secrets.mjs` over all tracked files in CI; `.env*` ignored; secrets are `SecretStr`; no key reaches the browser; AI keys encrypted (Fernet) and never returned; logs never contain headers, bodies or tokens | scanner clean (404 files); `test_access_logs_contain_no_private_content` |
| **Storage misconfiguration** | Local storage confined to its root; S3/R2 buckets must be private (documented); presigned URLs are short-lived | `DEPLOYMENT.md` |
| **Denial of service / resource exhaustion** | Cost-based rate limits per principal (uploads 30/h, AI 60/h, exports 10/h, …); JSON body limit (1 MB); upload limit (50 MB) and duration limit (15 min); bounded worker concurrency, timeouts, retries and dead-letter; caches and metric key sets are bounded | `test_phase5_integration.py` (limits, 413, lockout), worker tests |
| **Abuse of background processing** | Users can only create diagnostics jobs directly; analysis jobs come from validated uploads, are idempotent per (owner, key), cancellable, and run in a spawned child process with a timeout; one job cannot starve the API | `test_phase2_integration.py` |
| **AI data exfiltration** | Opt-in only (default off); prompts built from anonymous measured findings (no titles, lyrics, ids, device names, recordings); server proxy takes no private data from the database; output sanitised | `phase4-ai.spec.ts` (inspects what was sent) |

## HTTP security headers

API (every response): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `Permissions-Policy`, `Cache-Control:
no-store` (media sets its own private cache header), `X-Request-ID`, and `Strict-Transport-Security` outside development.

Web (`apps/web/security-headers.mjs`, emitted as `_headers`, used by `vite preview` and the nginx image):
`default-src 'self'; script-src 'self'` (no inline scripts, no `eval`), `style-src 'self' 'unsafe-inline'` (Radix UI injects
`<style>` elements at runtime — the only relaxation), `img-src 'self' data: blob:`, `media-src 'self' blob:` (+ API origin),
`connect-src 'self'` + the API origin + loopback addresses (so a learner can use a local model server), `worker-src 'self' blob:`,
`object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`; `Permissions-Policy: microphone=(self)`;
COOP `same-origin`; HSTS.

## Rate limits and quotas

In-process sliding windows keyed by a hash of the credential header (or client address when anonymous). Defaults: 900
requests/min per principal; uploads and re-analysis 30/h; AI calls 60/h; AI configuration 30/h; data export 10/h; content,
share and assignment writes 240/h; account deletion 5/h; 20 failed authentications per 5 minutes locks the source out for the
window. **Limitation:** state is per API process. Run one API replica or add an edge limiter (Caddy/Cloudflare) before scaling
horizontally. `ZEMA_TRUSTED_PROXY=true` is only for deployments where a proxy you control sets `X-Forwarded-For`.

## Database permissions

The application role is `NOSUPERUSER NOBYPASSRLS` (integration tests assert it); owner-level DDL is only run by migrations.
Workers and seeding use an explicit system context (`zema.system = on`); request handlers never do (except identity
provisioning and operations/administration endpoints, which run narrowly scoped system queries after an authorisation check).
Operational tables (`worker_heartbeats`) and deletions of content rows are system-only. Backups preserve forced RLS and policies
(`scripts/backup-drill.mjs` verifies this after a restore).

## What is not covered

No penetration test; no WAF; no DDoS protection beyond limits (use the CDN/edge); no hardware-backed key management (secrets
come from the platform's secret store); the Supabase hosted sign-in and S3/R2 adapters are unverified against live services; the
rate limiter is not shared across replicas; container images were not built or scanned in this environment (Docker engine
unavailable).
