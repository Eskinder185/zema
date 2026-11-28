# Incident response runbook

Where to look first: the administrator **Operations** page (`/operations`, backed by `GET /api/v1/admin/ops`), the readiness
probe (`/api/health/ready`), and structured logs (`docker compose ... logs --since 30m api worker`). Every log line is JSON with a
`request_id`; the same id is returned to the client in the `X-Request-ID` response header and in error bodies — ask the reporter
for it. Logs deliberately contain no audio, lyrics, tokens, ids or query strings.

## Severity

| Level | Examples | Response |
| --- | --- | --- |
| SEV1 | Suspected unauthorised access to recordings, secret exposure, data loss, service down | Act immediately; contain first, investigate after; notify the operator/owner |
| SEV2 | Analysis not completing, sign-in failing for many users, sustained 5xx | Same day |
| SEV3 | One user's import failing, slow pages, single worker down with others healthy | Next working day |

## Alerts the Operations page raises (thresholds in `ALERTS`, `routers/admin.py`)

| Alert | Trigger | First actions |
| --- | --- | --- |
| `no-live-worker` | no heartbeat in the last 90 s | `docker compose ... ps worker`; read its logs; check database connectivity; restart (`restart: unless-stopped` normally recovers) |
| `queue-backlog` | oldest queued job older than 10 min | worker alive? stuck job (`running` for > job timeout) — the reconciler reclaims stale jobs; raise `ZEMA_WORKER_CONCURRENCY` or add a worker; check disk/memory |
| `job-failures` | > 5 failed jobs in 24 h | group by job type in the Operations page; a wave of failures right after a deploy → roll back; many corrupt-media failures → likely a bad client or an abuse attempt (see rate limits) |
| `api-error-rate` | > 5 % server errors (and > 50 requests) | find the route in *top routes*; check logs by `request_id`; database and storage status on the same page; roll back if it began with a deploy |
| `api-latency` | p95 above 2 s | database load, heavy export/analysis on the API host, undersized container |
| `auth-abuse` | > 200 failed authentications since the API started | confirm the lockout is working (429 responses); consider an edge block of the source; rotate keys only if a token leak is suspected |
| `storage-failure` | write/read/delete of a test object failed | disk full or credentials/permissions (S3/R2); uploads and playback will fail until fixed |

## Playbooks

**Suspected cross-user data access / recording exposure (SEV1).** 1) Preserve evidence: copy the relevant logs and the audit
events (`audit_events` is append-only, readable by system context). 2) Contain: disable the affected route at the proxy or stop
the API; rotate `ZEMA_MEDIA_SIGNING_KEY` (invalidates all signed media links immediately). 3) Identify which accounts/recordings
by `request_id` and audit actions. 4) Fix, add a regression test (see `test_phase5_integration.py`), deploy. 5) Notify affected
users and any regulator as required (legal review needed — see the privacy draft). 6) Record a post-incident review.

**Secret exposure (SEV1).** Rotate immediately: database password (update `.env.production`, `ALTER ROLE zema_app PASSWORD …`),
`ZEMA_MEDIA_SIGNING_KEY`, `ZEMA_AI_SECRET_KEY` (stored AI keys then cannot be decrypted: users re-enter them), object-storage keys,
Supabase JWT/JWKS settings, CI secrets. Run `node scripts/scan-secrets.mjs` and `git log -S` to find the exposure; remove it from
history only with the owner's explicit approval (history rewrite is destructive).

**Database down.** `/api/health/ready` = 503, Operations unreachable. `docker compose ... ps postgres`, logs, disk space. Restart;
if the volume is damaged follow `BACKUP_RESTORE.md`. The web app keeps working offline from its cache; practice results are
buffered in browsers and sync later.

**Poisoned or abusive uploads.** Jobs run in child processes with a timeout and bounded decode, so they cannot take the API down.
If a user floods uploads: the limiter returns 429 (30 per hour); suspend the account if needed (delete or revoke roles), and
purge via the account-deletion routine.

**AI provider misbehaviour.** Disable it per user (Settings → AI helper → Off) or globally by leaving `ZEMA_AI_SECRET_KEY` rotated.
Deterministic coaching is unaffected.

**Bad release.** `./scripts/rollback.sh <previous-tag>`; migrations are backwards compatible for one release. If data was
damaged, restore the backup taken by `deploy.sh`.

## After every incident
Write down timeline, cause, user impact, what detected it, what fixed it and the follow-up (a test, an alert, a doc change). Update
this runbook if it was wrong or incomplete.
