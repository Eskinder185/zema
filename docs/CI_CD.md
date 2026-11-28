# CI/CD

> **None of these workflows has ever run.** There is no remote repository and nothing was pushed. They were validated as YAML and
> their shell steps were reviewed; their first real run will probably need fixes. Nothing here deploys automatically.

## Workflows (`.github/workflows/`)

| File | Trigger | What it does | Permissions |
| --- | --- | --- | --- |
| `ci.yml` | push, pull request | **frontend** (typecheck, ESLint, registry + i18n checks, notices/readiness not stale, Vitest, build, audio smoke) · **security** (secret scan, dependency audit: pnpm + pip-audit) · **backend** (ruff, mypy, pytest unit, PostgreSQL service: Alembic up → check → down → up, integration tests, contracts `--check`) · **e2e** (Playwright Chromium against a built preview, with PostgreSQL) · **browsers** (Firefox + WebKit smoke) · **containers** (builds the three images, no push) | `contents: read` |
| `release.yml` | manual (`workflow_dispatch`, input `version`) | refuses unless CI passed for the same commit; builds and pushes `api`, `worker`, `web` images to GHCR with the tag; runs in the `release` environment | `contents: read`, `packages: write` only in the publish job |
| `deploy.yml` | manual (inputs `environment`, `version`) | SSH to the target host, run `scripts/deploy.sh` (backup → pull → migrate → restart → readiness) and a readiness gate; runs in the chosen GitHub **environment** | `contents: read` |

Hardening in place: every third-party action is pinned to a full commit SHA with the version in a comment; default token permission is
read-only; no `pull_request_target`; secrets exist only in environments; concurrency groups stop overlapping deploys; deployment needs a
human to trigger *and* the environment's required reviewers to approve.

## One-time setup (owner, after creating a remote — not done)

1. Create the repository and push (**requires your explicit decision**; nothing here pushes).
2. Settings → Environments: create `release`, `staging` and `production`; add **required reviewers** to each; add environment secrets `DEPLOY_HOST`, `DEPLOY_USER`,
   `DEPLOY_SSH_KEY` (a dedicated deploy key with access only to the deploy user) and `DEPLOY_KNOWN_HOSTS` (the host's key line), and the
   environment variable `ZEMA_PUBLIC_URL` (e.g. `https://zema.example.org`).
3. Branch protection on `main`: require the CI checks, pull-request review, linear history; block force pushes.
4. Enable Dependabot alerts and secret scanning; set Actions to "read" permissions by default.
5. Make the GHCR packages private unless you intend public images.

## Updating pinned action SHAs

Do not use floating tags. To bump an action: look up the release on its repository, copy the full commit SHA of the tag
(`gh api repos/<owner>/<action>/git/ref/tags/<tag> --jq .object.sha`; if the tag is annotated, dereference it), update the `uses:` line and the
trailing `# vX.Y.Z` comment, and let CI run. Review the diff between versions first; treat action updates like dependency updates.

## Releasing (when you are ready — owner-authorised)

1. CI green on `main`. Update `RELEASE_NOTES.md` and `CHECKPOINT.md` with the evidence for this commit.
2. Create the version tag yourself (`git tag -a v0.5.0-rc.1 -m …` — **no tag exists today**) and push it.
3. Run **Release images** with the same version; confirm the images exist.
4. Run **Deploy** for `staging`, wait for approval and the readiness gate, run the smoke checklist (`DEPLOYMENT.md`), then **Deploy** for `production`.

## Rollback

* Application: run on the host `./scripts/rollback.sh <previous-version>` (or without an argument to use `.deployed-version.previous`), or
  re-run **Deploy** with the previous version. Migrations are written to be backward compatible for one release (expand → migrate → contract).
* Data: only if data was damaged, restore the pre-deploy backup (`scripts/deploy.sh` takes one automatically): `runbooks/BACKUP_RESTORE.md`.
* Never "fix forward" a failing release by editing production by hand without recording it.

## Local equivalent of CI

```powershell
pnpm typecheck; pnpm lint; pnpm test; pnpm test:integration; pnpm build; pnpm test:e2e
pnpm scan:secrets; pnpm audit:deps; pnpm notices:check; pnpm readiness:check
```

The same on Linux/macOS with `;` replaced by `&&` (or run them one by one).
