# Data Model

PostgreSQL 15+ (verified on 17). Models: `services/api/src/zema_api/models/`.
Migrations: `services/api/migrations/versions/` (`0001` schema, `0002` RLS +
triggers). `alembic check` reports no drift between models and migrations.

## 1. Conventions

- UUID primary keys (`gen_random_uuid()` server default, client `uuid4`);
  reference/catalog tables use stable string ids (`mezmur`, `krar-tezeta-major`).
- `timestamptz` everywhere; `created_at`/`updated_at` server defaults.
- Multilingual text as JSONB `{ "en": …, "am": …, "gez"?: … }`.
- Vocabularies as `VARCHAR` + named `CHECK` constraints (not PG enums).
- Naming convention for constraints/indexes (`ck_<table>_<name>`, `fk_…`, `ix_…`).

## 2. Entities (32 tables)

| Domain | Tables |
| --- | --- |
| Identity | `users`, `user_roles`, `profiles`, `user_preferences`, `vocal_profiles` |
| Catalog | `instruments`, `instrument_tuning_profiles`, `academies`, `learning_pathways`, `courses`, `lessons`, `exercises`, `rhythm_patterns` |
| Mezmur | `mezmurs`, `mezmur_versions`, `mezmur_lyrics`, `lyric_segments` |
| Media & rights | `media_assets`, `content_rights` |
| Analysis | `analysis_algorithms`, `reference_pitch_contours` |
| Practice | `practice_sessions`, `performance_metrics`, `mistake_events`, `recommendations`, `achievements`, `user_achievements`, `favorites` |
| Workflow | `processing_jobs`, `instructor_reviews`, `publication_events`, `audit_events` |

Key constraints:

- `users (auth_provider, external_subject)` unique; providers `supabase|dev`.
- `mezmur_versions`: `reference_audio_id IS NULL OR rights_id IS NOT NULL`;
  at most one `is_current` version per mezmur (partial unique index).
- `media_assets`: platform media (`owner_id IS NULL`) requires `rights_id`.
- `lyric_segments`: `start_s ≥ 0 AND end_s > start_s`, unique `(lyrics_id, seq)`.
- `performance_metrics`: `0 ≤ overall ≤ 100`, `0 ≤ coverage ≤ 1`.
- `processing_jobs`: type/status vocabularies, `attempts ≥ 0`, `max_attempts ≥ 1`.
- Publication status on courses, lessons, mezmurs, pathways:
  `draft | in-review | approved | published | archived`; transitions logged in `publication_events`.

## 3. Indexes

Owner/time access paths: `practice_sessions (user_id, started_at)`,
`processing_jobs (status, queued_at)` and `(owner_id, queued_at)`,
`media_assets (owner_id, created_at)`, `recommendations (user_id, created_at)`,
`vocal_profiles (user_id, measured_at)`, `audit_events (entity_type, entity_id)`,
`publication_events (entity_type, entity_id)`, plus FK indexes on child tables.

## 4. Seed data

`python -m zema_api.cli seed` (idempotent upserts) loads
`content/catalog/{instruments,academies,pathways}.json` and the
`analysis_algorithms` registry (`zema_api/seed.py`).

## 5. Versioning and historic preservation

- Every persisted analysis or score references `analysis_algorithms (key, version)`.
  Changing an algorithm's behaviour requires a new version row; old rows stay.
- `reference_pitch_contours` are immutable (trigger allows only setting
  `superseded_by_id`; deletes forbidden). Re-analysis inserts a new row.
- `practice_sessions` store the exact `mezmur_version_id`, `reference_contour_id`
  and latency used; `performance_metrics` reference the scoring algorithm and
  are immutable (UPDATE trigger). FKs to algorithms/contours are `RESTRICT`.
- Consequently, when reference audio or algorithms improve, past results remain
  reproducible and are never silently rescored; rescoring creates new metrics.

## 6. Row-level security

Helper functions: `zema_current_user_id()` (from `zema.user_id`) and
`zema_is_system()` (from `zema.system`). Policies (all `FORCE`):

| Tables | Policy |
| --- | --- |
| `users` (id), `profiles`, `user_preferences`, `vocal_profiles`, `practice_sessions`, `performance_metrics`, `mistake_events`, `recommendations`, `user_achievements`, `favorites`, `processing_jobs` (owner_id) | owner or system, for reads and writes |
| `user_roles` | read own; write system only |
| `media_assets` | read own, or public platform media; write own |
| `instructor_reviews` | learner or instructor read; instructor writes |
| `audit_events` | insert anyone; read system only; no update/delete policy + append-only trigger |

Catalog tables are public reference data (no RLS); writes to them go through
system contexts (seed, future CMS with role checks).

**Requirement:** the API/worker role is `NOSUPERUSER NOBYPASSRLS`. The
integration test suite asserts this before running.

## 7. Ownership checks in the API

RLS is defence in depth; handlers also check ownership (e.g. `GET /jobs/{id}`
compares `owner_id`). Child rows (metrics, mistakes) denormalise `user_id` so
policies stay simple and index-friendly.

---

## Phase 2 additions (migration 0003)

| Change | Purpose |
| --- | --- |
| `library_items` (RLS by owner) | Private mezmur imports: Amharic/English titles, alt spellings, transliteration, performer, context (devotional vs formal liturgical), rights status, `external_url` (link-only, https), lyrics (JSON), `adaptation_allowed`, processing status/job/analysis pointers |
| `media_assets.variant`, `derived_from_id`, `original_filename` + unique partial index (owner, checksum) | Original vs playback derivative; duplicate detection |
| `reference_pitch_contours.owner_id/config_hash/reliable/verification_status/report/waveform_storage_key` + RLS | Per-user analyses cached by content+config hash; automatic results are `automatic-unverified` |
| `reference_melody_versions` (RLS) | Non-destructive edit operations, parent version, alternate-version label, draft/approved |
| `processing_jobs.progress/stage/cancel_requested/idempotency_key/next_attempt_at/dead_lettered_at` | Progress, cancellation, idempotency (unique per owner+key), retry backoff, dead-letter marker |
| `performance_metrics.status/reasons`, `overall` nullable | `insufficient-evidence` results are stored without a number (`scored ⇒ overall NOT NULL`) |
| `practice_sessions.library_item_id/melody_version_id/exercise_key/mode/transposition/speed/scoring_config_hash` | Exactly what was scored, under which configuration (compatible-progress queries) |
| `vocal_profiles.comfortable_*/speaking_midi/stability/matching/details` | Observed vs comfortable range history |

Storage layout: `users/{owner}/media/{sha256}/original.<ext>` and `playback.mp3`;
`users/{owner}/analyses/{sha256}/{config_hash}/{melody,waveform,report}.json`. Deleting an item removes
the original and playback from storage; analysis artifacts remain only while referenced by history.

## Phase 4 additions (migration 0004)

New tables (all user-owned tables use FORCE row-level security; see §6 for the context settings):

| Table | Purpose | Access |
| --- | --- | --- |
| `content_items` | Authored content moving through the workflow (`course`, `exercise`, `rhythm-pattern`, `tuning-profile`, `lyrics`, `mezmur`, `lesson-package`, `demonstration`) | Owner; content editors and reviewers read all; **published** (and not scheduled for later) rows are public |
| `content_versions` | Immutable snapshots (title, body, rights, sources, `has_audio`) | Insert only; no UPDATE policy and an append-only trigger |
| `content_reviews` | Append-only reviews (`technical`, `content`, `rights`, `audio-quality`) against a specific version | Reviewers only, never on their own content |
| `lyrics_documents` | Synchronised lyrics (`zema.lyrics/1`) with history | Owner |
| `collections` | Collections and playlists | Owner |
| `shares`, `share_annotations` | A learner's explicit, revocable share of ONE practice session or recording with ONE instructor, plus timestamped comments | Learner always; instructor only while `status = 'active'` |
| `assignments` | Instructor → learner lesson assignments | Both parties |
| `ai_provider_configs` | Optional AI provider; API key encrypted (Fernet) and never returned | Owner |
| `learner_state` | One JSON document of synchronised learner settings with an optimistic version | Owner |

Changed: `user_roles.role` gains `reviewer`; publication states are now `draft`, `processing`, `needs-technical-review`,
`needs-content-review`, `approved`, `published`, `archived`, `rejected` (legacy `in-review` rows become
`needs-content-review`); status columns widened to 24 characters; `publication_events.entity_type` gains `content_item`.

### Workflow guard (database level)

`zema_content_guard()` (a `BEFORE UPDATE` trigger on `content_items`) enforces, independently of the API:

* the legal transition table (no jump from draft to published; archived/rejected return to draft only);
* role requirements (`zema_has_role()` reads `user_roles` for the current user; administrators imply every role);
* required evidence: technical approval of the current version before content review; content **and** rights approvals
  (plus audio-quality when the version has audio) before approval;
* separation of duties: a reviewer cannot move or review their own content (also enforced by the review insert policy);
* `published_version` can only be set to the approved current version; new versions only while the item is a draft.

Instructors read a learner's data only through additional permissive SELECT policies that require an **active** share
for exactly that session (`practice_sessions`, `performance_metrics`, `mistake_events`) or recording (`library_items`).
Shared audio is served through short-lived signed URLs and the media endpoint re-checks the share on every fetch.
