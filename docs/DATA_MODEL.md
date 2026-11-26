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
