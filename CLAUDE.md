# CLAUDE.md

Guidance for Claude Code (and any coding agent) working in this repository.
The rules below are identical to `AGENTS.md`; keep both files in sync.

Quick commands: `pnpm dev` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm test:integration` · `pnpm test:e2e` · `pnpm build` (see README.md).


These rules apply to every human or AI contributor, in every phase. `CLAUDE.md`
contains the same rules. If a task conflicts with a rule, stop and ask.

## 1. Product integrity (non-negotiable)

1. **No fake functionality.** Never ship a button, score, chart or message that
   pretends to work. Unbuilt areas render `PendingPage` / a `StatusBadge` with
   their planned phase.
2. **No simulated analysis presented as real.** Scores and feedback must come
   from real signal processing of the learner's audio. Synthetic signals are
   allowed only in tests and in explicitly labelled self-checks (`synthetic: true`).
3. **Deterministic DSP first.** Musical evaluation uses deterministic, versioned
   algorithms. LLMs/AI are optional enhancements behind replaceable provider
   interfaces and are never required for core features.
4. **Never classify a voice definitively.** Range results are estimates with
   candidate voice types and a disclaimer (`estimateVocalRange` guardrails).
5. **Ethiopian traditions are first-class.** Do not force 12-TET judgements on
   qenet; never invent interval sets for the Yaredic modes (Ge'ez, Ezel,
   Araray) — they require expert definition (CONTENT_POLICY.md).
6. **No paid tier, no paid API dependency** for core functionality.
7. **Claims need evidence.** Do not call anything production-ready or "done"
   without recorded test evidence in `CHECKPOINT.md`.

## 2. Privacy & security

- Process microphone audio locally whenever feasible. Uploading audio is always
  an explicit, separate user action.
- Release microphone streams and AudioContexts when practice ends (unmount,
  `pagehide`, stop). `MicrophoneSession.release()` must stay idempotent.
- Never commit secrets, `.env`, personal recordings, private media or model
  weights (see `.gitignore`). Use `.env.example` for documented placeholders.
- Development authentication (`X-Zema-Dev-User`) must remain impossible in
  staging/production (enforced in `Settings`; keep the tests).
- The application database role must not be a superuser or have BYPASSRLS.
  User-owned tables need RLS policies (migration 0002 pattern).
- Never log raw audio, tokens or free-text personal data. Audit events are
  append-only.

## 3. Audio engineering

- The **audio sample clock is authoritative** (AUDIO_ENGINE_SPEC.md §2). Never
  timestamp analysis with `requestAnimationFrame`/`performance.now()`.
- Every persisted analysis/score references an `analysis_algorithms` row
  (key + semver). Changing parameters or behaviour ⇒ bump the version and
  register it in `zema_api/seed.py`. Historic results are immutable.
- Analysis capture disables echo cancellation, noise suppression and AGC.
- Handle: unsupported browsers, denied permission, missing/busy devices,
  interrupted/suspended contexts, Bluetooth latency, iOS gesture requirements.

## 4. Engineering workflow

- Monorepo: pnpm workspaces (TS) + uv workspace (Python). Commit lockfiles.
- Before declaring work complete run: `pnpm typecheck`, `pnpm lint`,
  `pnpm test`, `pnpm test:integration` (with a test DB), `pnpm build`, and
  `pnpm test:e2e` for UI/audio changes. Record results in `CHECKPOINT.md`.
- API changes ⇒ `pnpm contracts:generate` and commit the generated files.
- Schema changes ⇒ a new Alembic revision (never edit released migrations);
  `alembic check` must report no drift.
- New features ⇒ add/update an entry in `docs/feature-registry.json` with
  source files, tests and limitations; `pnpm registry:check` must pass.
- New user-facing strings ⇒ add to both `en.ts` and `am.ts` (parity test).
- Keep components accessible: labelled controls, keyboard operable, ≥44 px
  touch targets for practice controls, honour reduced motion and high contrast.
- Prefer small, reviewable changes. Do not push, merge, deploy or publish
  without explicit human authorisation. Ask before destructive operations,
  paid services or handling secret credentials.

## 5. Content

- Only rights-cleared media may be published (`content_rights` row required —
  enforced by DB constraints). Never add copyrighted recordings, lyrics or
  lesson material without documented permission.
- Lessons and Ethiopian-tradition content require instructor review before
  publication (draft → in-review → approved → published).
- Do not copy proprietary code, branding, illustrations, UI designs or catalogs
  from other products (including Simply Sing). ZEMA is an original product.

## 6. Where things are

| Area | Path |
| --- | --- |
| Web app | `apps/web` |
| API | `services/api` (FastAPI, SQLAlchemy, Alembic) |
| Worker | `services/worker` |
| Browser audio engine / Python DSP | `packages/audio-engine` (`src/`, `py/`) |
| Music theory & scoring | `packages/music-engine` |
| Design system | `packages/ui` |
| Translations | `packages/i18n` |
| API contracts (generated) | `packages/contracts` |
| Catalog data | `content/catalog` |
| Specs & plans | `docs/` · status: `CHECKPOINT.md` · next steps: `HANDOFF.md` |
