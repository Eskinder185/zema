# Security

## Reporting

Report vulnerabilities privately to the project maintainers (do not open a
public issue). Include reproduction steps and affected versions. Until a
dedicated security contact is published, use the repository owner's private
channel.

## Threat model (updated in Phase 5; full detail in docs/SECURITY_ARCHITECTURE.md)

| Asset | Threats | Controls |
| --- | --- | --- |
| Learner audio | Interception, unintended upload, retention | Live practice analysed in-browser; uploads (imports) are an explicit user action, private, deletable, with optional automatic retention purge; test recordings stay in the tab (object URLs revoked); capture released on stop/unmount/`pagehide` |
| Accounts | Token forgery, dev-auth leakage | Supabase JWTs verified (signature, `aud`, `iss`, `exp`, required claims; HS256 or JWKS RS256/ES256); dev identity refused unless `ZEMA_ENV` ∈ {development, test} **and** explicitly enabled — enforced at settings load and per request |
| User data | Cross-user access | PostgreSQL RLS with FORCE on all user-owned tables; per-transaction `zema.user_id` context; API ownership checks; non-superuser app role required (integration tests assert it) |
| Historic results | Tampering | Triggers make performance metrics and reference contours immutable; audit trail append-only and system-readable only; FK `RESTRICT` on referenced algorithms |
| Media storage | Path traversal, public exposure | Strict key validation; local backend confined to its root; S3/R2 buckets private with presigned URLs |
| Secrets | Commit leakage | `.env*` ignored (except `.env.example`); settings use `SecretStr`; production refuses default DB credentials and wildcard CORS |
| Web app | XSS, clickjacking, sniffing, feature abuse | Strict CSP (no inline scripts), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy: microphone=(self)` from one source (`apps/web/security-headers.mjs`) for Vite preview, `_headers` and nginx; API adds CSP `default-src 'none'`, HSTS (non-dev), `no-store`, `no-referrer` |
| API abuse | Brute force, floods, oversized bodies, enumeration | Cost-based sliding-window rate limits, failed-auth lockout, 1 MB non-upload body limit, restrictive CORS, generic 500s with request id, sanitised logs |
| Data lifecycle | Retention, erasure | Export, per-item delete, automatic retention, account deletion (anonymises the account row; audit log keeps ids and timestamps only) |

## Rules

- Never commit credentials, personal recordings, private media or model weights.
- Staging/production secrets live in the hosting platform's secret manager.
- The database role used by the API and worker must be `NOSUPERUSER NOBYPASSRLS`.
- Worker and seeding use an explicit *system* RLS context (`zema.system = on`);
  request handlers never do, except for identity provisioning in `provision_user`.
- Dependencies are pinned through `pnpm-lock.yaml` and `uv.lock`; add packages
  only from their official registries after checking maintenance status and license.
- Do not log tokens, raw audio or free-text personal data.

## Known gaps (tracked in CHECKPOINT.md and docs/KNOWN_LIMITATIONS.md)

- **No independent security review or penetration test** has been performed; the Phase 5 audit was an engineering review with automated
  tests (two-user isolation, route authorisation inventory, header, CORS, rate-limit, log-hygiene tests).
- Rate limiter and lockout are in-process (per replica); add an edge limiter for multi-replica deployments.
- Supabase verification and the hosted sign-in client have not been exercised against a real project; no MFA/social login.
- Dependency scanning runs locally (`pip-audit`, `pnpm audit` via `scripts/audit-deps.mjs`) and in CI definitions that have never run on a remote.
- Container images were never built; production compose hardening is validated only syntactically.
- The S3/R2 storage adapter has not been tested against a real bucket.
