# ZEMA · ዜማ

**Ethiopian Orthodox music education with a teacher that listens.**

ZEMA teaches mezmur (መዝሙር) and the traditional instruments of the Ethiopian
Orthodox Tewahedo Church through five independent, interconnected academies:

| Academy | | Focus |
| --- | --- | --- |
| Mezmur | መዝሙር | Singing: breath, pitch, melody, Amharic & Ge'ez lyrics |
| Kebero | ከበሮ | Liturgical drum: strokes, patterns, tempo |
| Tsenatsil | ጸናጽል | Sistrum: pulse and ensemble synchrony |
| Begena | በገና | Ten-string lyre of prayer: tuning and plucking |
| Krar | ክራር | Bowl lyre: qenet tuning and melodies |

> **Status: release candidate engineering complete; not released.** Phases 1–5 are implemented and tested locally (see
> [CHECKPOINT.md](CHECKPOINT.md) for evidence and [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) for what is and is
> not verified). Audio analysis has only been validated with **synthetic** signals — no real recordings, instruments or phones —
> and instructor, native-speaker and legal reviews are outstanding ([docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md)).
> Nothing has been deployed, pushed or published.

## Quick start

Prerequisites: Node 22+, pnpm 10 (`corepack enable`), [uv](https://docs.astral.sh/uv/),
and either Docker or a local PostgreSQL 15+ installation.

```bash
pnpm bootstrap            # checks tools, creates .env, installs JS + Python deps
```

Database and Redis — choose one:

```bash
pnpm docker:up            # Postgres + Redis + migrations + API + worker in Docker
```

```bash
pnpm db:local init        # no Docker: private Postgres cluster in .data/ (port 54329)
```

Then (for the local-cluster path set the URLs it prints in `.env`):

```bash
pnpm db:migrate && pnpm db:seed
pnpm dev                  # API on :8000, web on http://localhost:5173
```

Windows: `powershell -ExecutionPolicy Bypass -File scripts\bootstrap.ps1`;
Linux/macOS: `./scripts/bootstrap.sh`.

## Commands

| Task | Command |
| --- | --- |
| Install dependencies | `pnpm bootstrap` (or `pnpm install && uv sync`) |
| Start development (API + web) | `pnpm dev` (add `-- --worker` to also run the worker; needs Redis) |
| Web only / API only / worker | `pnpm dev:web` · `pnpm dev:api` · `pnpm dev:worker` |
| Production build | `pnpm build` (output `apps/web/dist`); API/worker images via Docker |
| Type checking | `pnpm typecheck` (tsc for all packages + mypy --strict) |
| Linting | `pnpm lint` (ESLint, ruff, ruff format, feature-registry check) |
| Unit tests | `pnpm test` (Vitest + pytest, no services needed) |
| Integration tests | `pnpm test:integration` (needs `ZEMA_TEST_DATABASE_URL`) |
| End-to-end tests | `pnpm test:e2e` (Playwright, real Chrome with fake audio device) |
| Docker services | `pnpm docker:up` · `pnpm docker:down` |
| Migrations | `pnpm db:migrate` · seed: `pnpm db:seed` |
| Roles / first administrator | `uv run --package zema-api python -m zema_api.cli grant-role --subject <dev-subject> --role admin` (sign in once first) |
| Local Postgres (no Docker) | `pnpm db:local init|start|stop|status|reset` |
| Regenerate API contracts | `pnpm contracts:generate` |
| Secret scan · dependency audit | `pnpm scan:secrets` · `pnpm audit:deps` |
| Third-party notices · readiness report | `pnpm notices:generate` · `pnpm readiness:generate` (`:check` variants fail when stale) |
| Backup/restore drill (local dev DB) | `pnpm backup:drill` |
| Firefox + WebKit smoke tests | PowerShell: `$env:ZEMA_BROWSER_MATRIX=1; pnpm exec playwright test tests/e2e/browsers.spec.ts --project=firefox --project=webkit` · bash: `ZEMA_BROWSER_MATRIX=1 pnpm exec playwright test …` |

## Repository layout

```
apps/web              React 19 + TypeScript + Vite + Tailwind 4 frontend
services/api          FastAPI, SQLAlchemy 2, Alembic (PostgreSQL)
services/worker       Redis Streams job worker (NumPy/SciPy/librosa)
packages/audio-engine Browser capture/DSP (TS) and server DSP (Python, py/)
packages/music-engine Pitch theory, Ethiopian modes, vocal range, scoring
packages/ui           Design tokens, accessible components, canvas visualisations
packages/i18n         English / Amharic resources, Ge'ez utilities
packages/contracts    OpenAPI schema + generated TypeScript types and client
content               Catalog data (academies, instruments, pathways), fixtures policy
infrastructure        Dockerfile, Postgres init, Cloudflare and API hosting adapters
docs                  Specifications, plans, feature registry, screenshots
tests/e2e             Playwright end-to-end tests
```

## Documentation

- Rules for contributors and agents: [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md)
- [Product requirements](docs/PRODUCT_REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Audio engine spec](docs/AUDIO_ENGINE_SPEC.md) · [Data model](docs/DATA_MODEL.md) · [Design system](docs/DESIGN_SYSTEM.md)
- [Security](SECURITY.md) · [Security architecture](docs/SECURITY_ARCHITECTURE.md) · [Content policy](docs/CONTENT_POLICY.md) · [Testing](docs/TESTING.md)
- Run it: [Quick start](docs/QUICKSTART.md) · [Developer guide](docs/DEVELOPER_GUIDE.md) · [Environment](docs/ENVIRONMENT.md) · [Deployment](docs/DEPLOYMENT.md) · [CI/CD](docs/CI_CD.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)
- Operate it: [Backup & restore](docs/runbooks/BACKUP_RESTORE.md) · [Incident response](docs/runbooks/INCIDENT_RESPONSE.md)
- Use it: [Learner guide](docs/USER_GUIDE.md) · [Instructor guide](docs/INSTRUCTOR_GUIDE.md) · [Importing audio](docs/AUDIO_IMPORT_GUIDE.md) · [Instrument calibration](docs/INSTRUMENT_CALIBRATION_GUIDE.md)
- Evidence: [Audio benchmarks](docs/AUDIO_BENCHMARK_REPORT.md) · [Instrument validation](docs/INSTRUMENT_VALIDATION.md) · [Accessibility](docs/ACCESSIBILITY_REPORT.md) · [Browsers](docs/BROWSER_COMPATIBILITY.md) · [Real-device checklist](docs/REAL_DEVICE_CHECKLIST.md)
- Governance: [Production readiness](docs/PRODUCTION_READINESS.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md) · [Content rights](docs/CONTENT_RIGHTS_REGISTER.md) · [Privacy draft](docs/PRIVACY_POLICY_DRAFT.md) · [Terms draft](docs/TERMS_DRAFT.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Release notes](RELEASE_NOTES.md)
- [Feature registry](docs/feature-registry.json) · [Checkpoint](CHECKPOINT.md) · [Handoff](HANDOFF.md)

## Principles

Real audio analysis only · deterministic DSP before AI · privacy by default
(audio is analysed on-device) · Ethiopian traditions as first-class
requirements · English and Amharic with Ge'ez support · no paid tier.

ZEMA is an original product. It does not use code, branding, designs or
content from other music-learning applications.
