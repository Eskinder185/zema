# Security

## Reporting

Report vulnerabilities privately to the project maintainers (do not open a
public issue). Include reproduction steps and affected versions. Until a
dedicated security contact is published, use the repository owner's private
channel.

## Threat model (Phase 1)

| Asset | Threats | Controls |
| --- | --- | --- |
| Learner audio | Interception, unintended upload, retention | Analysed in-browser; nothing uploaded in Phase 1; test recordings stay in the tab (object URLs revoked); capture released on stop/unmount/`pagehide` |
| Accounts | Token forgery, dev-auth leakage | Supabase JWTs verified (signature, `aud`, `iss`, `exp`, required claims; HS256 or JWKS RS256/ES256); dev identity refused unless `ZEMA_ENV` ∈ {development, test} **and** explicitly enabled — enforced at settings load and per request |
| User data | Cross-user access | PostgreSQL RLS with FORCE on all user-owned tables; per-transaction `zema.user_id` context; API ownership checks; non-superuser app role required (integration tests assert it) |
| Historic results | Tampering | Triggers make performance metrics and reference contours immutable; audit trail append-only and system-readable only; FK `RESTRICT` on referenced algorithms |
| Media storage | Path traversal, public exposure | Strict key validation; local backend confined to its root; S3/R2 buckets private with presigned URLs |
| Secrets | Commit leakage | `.env*` ignored (except `.env.example`); settings use `SecretStr`; production refuses default DB credentials and wildcard CORS |
| Web app | Clickjacking, sniffing, feature abuse | `_headers`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy: microphone=(self)`; API adds `nosniff`, `no-store`, `no-referrer` |

## Rules

- Never commit credentials, personal recordings, private media or model weights.
- Staging/production secrets live in the hosting platform's secret manager.
- The database role used by the API and worker must be `NOSUPERUSER NOBYPASSRLS`.
- Worker and seeding use an explicit *system* RLS context (`zema.system = on`);
  request handlers never do, except for identity provisioning in `provision_user`.
- Dependencies are pinned through `pnpm-lock.yaml` and `uv.lock`; add packages
  only from their official registries after checking maintenance status and license.
- Do not log tokens, raw audio or free-text personal data.

## Known gaps (tracked in CHECKPOINT.md)

- No rate limiting yet (planned with hosted deployment, Phase 5).
- No dependency vulnerability scanning in CI yet (add `pnpm audit` / `pip-audit`).
- Supabase verification has not been exercised against a real project.
- Content Security Policy header not yet defined (needs final API origin).
