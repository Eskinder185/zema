"""initial schema

Revision ID: 0001
Revises:
Create Date: 2026-11-25 22:10:49.176673+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Generated from SQLAlchemy models (alembic --autogenerate), then reviewed.
    op.create_table(
        "analysis_algorithms",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("version", sa.String(length=32), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column(
            "parameters",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deprecated_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "kind IN ('pitch', 'onset', 'beat', 'scoring', 'alignment', 'range')",
            name=op.f("ck_analysis_algorithms_kind"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_analysis_algorithms")),
        sa.UniqueConstraint("key", "version", name=op.f("uq_analysis_algorithms_key_version")),
    )
    op.create_table(
        "instruments",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("family", sa.String(length=32), nullable=False),
        sa.Column(
            "name",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "description",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.Column("string_count", sa.SmallInteger(), nullable=True),
        sa.Column(
            "analysis",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_instruments")),
    )
    op.create_table(
        "learning_pathways",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("audience", sa.String(length=32), nullable=False),
        sa.Column(
            "name",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "summary",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "steps",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.Column("publication_status", sa.String(length=16), nullable=False),
        sa.CheckConstraint(
            "publication_status IN ('draft', 'in-review', 'approved', 'published', 'archived')",
            name=op.f("ck_learning_pathways_publication_status"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_learning_pathways")),
    )
    op.create_table(
        "mezmurs",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column(
            "title",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "description",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.Column(
            "tags",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("liturgical_mode", sa.String(length=16), nullable=True),
        sa.Column("difficulty", sa.SmallInteger(), nullable=False),
        sa.Column("publication_status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "liturgical_mode IS NULL OR liturgical_mode IN ('geez', 'ezel', 'araray')",
            name=op.f("ck_mezmurs_mode"),
        ),
        sa.CheckConstraint(
            "publication_status IN ('draft', 'in-review', 'approved', 'published', 'archived')",
            name=op.f("ck_mezmurs_publication_status"),
        ),
        sa.CheckConstraint("difficulty BETWEEN 1 AND 5", name=op.f("ck_mezmurs_difficulty")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_mezmurs")),
        sa.UniqueConstraint("slug", name=op.f("uq_mezmurs_slug")),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("auth_provider", sa.String(length=20), nullable=False),
        sa.Column("external_subject", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("auth_provider IN ('supabase', 'dev')", name=op.f("ck_users_auth_provider")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint(
            "auth_provider", "external_subject", name=op.f("uq_users_auth_provider_external_subject")
        ),
    )
    op.create_table(
        "academies",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.Column("instrument_id", sa.String(length=32), nullable=False),
        sa.Column(
            "name",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "tagline",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "focus_areas",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "levels",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("curriculum_status", sa.String(length=40), nullable=False),
        sa.Column("lessons_planned_phase", sa.SmallInteger(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["instrument_id"],
            ["instruments.id"],
            name=op.f("fk_academies_instrument_id_instruments"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_academies")),
    )
    op.create_table(
        "audit_events",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=True),
        sa.Column(
            "metadata",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"], ["users.id"], name=op.f("fk_audit_events_actor_id_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_events")),
    )
    op.create_index("ix_audit_events_entity", "audit_events", ["entity_type", "entity_id"], unique=False)
    op.create_table(
        "content_rights",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("holder_name", sa.String(length=255), nullable=False),
        sa.Column("license", sa.String(length=32), nullable=False),
        sa.Column("attribution", sa.Text(), nullable=True),
        sa.Column("permission_document_key", sa.String(length=512), nullable=True),
        sa.Column("territory", sa.String(length=64), nullable=True),
        sa.Column("allows_redistribution", sa.Boolean(), nullable=False),
        sa.Column("allows_analysis", sa.Boolean(), nullable=False),
        sa.Column("valid_from", sa.Date(), nullable=True),
        sa.Column("valid_until", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("verified_by", sa.Uuid(), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "license IN ('owned', 'licensed', 'permission-granted', 'public-domain', 'cc-by', 'cc-by-sa', 'user-private')",
            name=op.f("ck_content_rights_license"),
        ),
        sa.CheckConstraint(
            "valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from",
            name=op.f("ck_content_rights_validity"),
        ),
        sa.ForeignKeyConstraint(
            ["verified_by"],
            ["users.id"],
            name=op.f("fk_content_rights_verified_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_rights")),
    )
    op.create_table(
        "favorites",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("target_type", sa.String(length=16), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "target_type IN ('mezmur', 'exercise', 'lesson')", name=op.f("ck_favorites_target_type")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_favorites_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "target_type", "target_id", name=op.f("pk_favorites")),
    )
    op.create_table(
        "instrument_tuning_profiles",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("instrument_id", sa.String(length=32), nullable=False),
        sa.Column("qenet", sa.String(length=32), nullable=True),
        sa.Column(
            "string_targets",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.Column("review_status", sa.String(length=40), nullable=False),
        sa.Column("version", sa.SmallInteger(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "review_status IN ('approximation-published', 'requires-expert-definition', 'expert-reviewed')",
            name=op.f("ck_instrument_tuning_profiles_review_status"),
        ),
        sa.ForeignKeyConstraint(
            ["instrument_id"],
            ["instruments.id"],
            name=op.f("fk_instrument_tuning_profiles_instrument_id_instruments"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_instrument_tuning_profiles")),
    )
    op.create_index(
        op.f("ix_instrument_tuning_profiles_instrument_id"),
        "instrument_tuning_profiles",
        ["instrument_id"],
        unique=False,
    )
    op.create_table(
        "processing_jobs",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("type", sa.String(length=48), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="queued", nullable=False),
        sa.Column(
            "payload",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "result",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("attempts", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("max_attempts", sa.SmallInteger(), server_default="3", nullable=False),
        sa.Column("queued_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')",
            name=op.f("ck_processing_jobs_status"),
        ),
        sa.CheckConstraint(
            "type IN ('diagnostics.ping', 'audio.selftest', 'audio.analyze_reference', 'audio.analyze_take')",
            name=op.f("ck_processing_jobs_type"),
        ),
        sa.CheckConstraint("attempts >= 0 AND max_attempts >= 1", name=op.f("ck_processing_jobs_attempts")),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_processing_jobs_owner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_processing_jobs")),
    )
    op.create_index(
        "ix_processing_jobs_owner_created", "processing_jobs", ["owner_id", "queued_at"], unique=False
    )
    op.create_index(
        "ix_processing_jobs_status_queued", "processing_jobs", ["status", "queued_at"], unique=False
    )
    op.create_table(
        "publication_events",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=False),
        sa.Column("from_status", sa.String(length=16), nullable=True),
        sa.Column("to_status", sa.String(length=16), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "entity_type IN ('course', 'lesson', 'mezmur', 'learning_pathway', 'rhythm_pattern')",
            name=op.f("ck_publication_events_entity_type"),
        ),
        sa.CheckConstraint(
            "to_status IN ('draft', 'in-review', 'approved', 'published', 'archived')",
            name=op.f("ck_publication_events_to_status"),
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"], ["users.id"], name=op.f("fk_publication_events_actor_id_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_publication_events")),
    )
    op.create_index(
        "ix_publication_events_entity", "publication_events", ["entity_type", "entity_id"], unique=False
    )
    op.create_table(
        "recommendations",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("source", sa.String(length=16), nullable=False),
        sa.Column("kind", sa.String(length=48), nullable=False),
        sa.Column(
            "payload",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("generator_version", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("source IN ('rule', 'instructor', 'ai')", name=op.f("ck_recommendations_source")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_recommendations_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_recommendations")),
    )
    op.create_index(
        "ix_recommendations_user_created", "recommendations", ["user_id", "created_at"], unique=False
    )
    op.create_table(
        "rhythm_patterns",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("instrument_id", sa.String(length=32), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column(
            "name",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("meter", sa.String(length=16), nullable=False),
        sa.Column("default_tempo_bpm", sa.Float(), nullable=False),
        sa.Column(
            "events",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("review_status", sa.String(length=40), nullable=False),
        sa.Column("version", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint(
            "review_status IN ('approximation-published', 'requires-expert-definition', 'expert-reviewed')",
            name=op.f("ck_rhythm_patterns_review_status"),
        ),
        sa.ForeignKeyConstraint(
            ["instrument_id"],
            ["instruments.id"],
            name=op.f("fk_rhythm_patterns_instrument_id_instruments"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rhythm_patterns")),
        sa.UniqueConstraint("slug", name=op.f("uq_rhythm_patterns_slug")),
    )
    op.create_index(
        op.f("ix_rhythm_patterns_instrument_id"), "rhythm_patterns", ["instrument_id"], unique=False
    )
    op.create_table(
        "user_preferences",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("language", sa.String(length=8), server_default="en", nullable=False),
        sa.Column("theme", sa.String(length=8), server_default="system", nullable=False),
        sa.Column("reduced_motion", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("high_contrast", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("large_text", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("preferred_input_label", sa.String(length=255), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("language IN ('en', 'am')", name=op.f("ck_user_preferences_language")),
        sa.CheckConstraint("theme IN ('system', 'light', 'dark')", name=op.f("ck_user_preferences_theme")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_preferences_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_user_preferences")),
    )
    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("granted_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "role IN ('learner', 'instructor', 'content-editor', 'admin')", name=op.f("ck_user_roles_role")
        ),
        sa.ForeignKeyConstraint(
            ["granted_by"], ["users.id"], name=op.f("fk_user_roles_granted_by_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_roles_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "role", name=op.f("pk_user_roles")),
    )
    op.create_table(
        "vocal_profiles",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("lowest_midi", sa.SmallInteger(), nullable=True),
        sa.Column("highest_midi", sa.SmallInteger(), nullable=True),
        sa.Column(
            "candidates",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("confidence", sa.String(length=16), nullable=False),
        sa.Column("voiced_sample_count", sa.Integer(), nullable=False),
        sa.Column("algorithm_id", sa.Uuid(), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "confidence IN ('insufficient', 'low', 'moderate')", name=op.f("ck_vocal_profiles_confidence")
        ),
        sa.CheckConstraint(
            "lowest_midi IS NULL OR highest_midi IS NULL OR lowest_midi <= highest_midi",
            name=op.f("ck_vocal_profiles_range"),
        ),
        sa.ForeignKeyConstraint(
            ["algorithm_id"],
            ["analysis_algorithms.id"],
            name=op.f("fk_vocal_profiles_algorithm_id_analysis_algorithms"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_vocal_profiles_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_vocal_profiles")),
    )
    op.create_index(
        "ix_vocal_profiles_user_measured", "vocal_profiles", ["user_id", "measured_at"], unique=False
    )
    op.create_table(
        "achievements",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("academy_id", sa.String(length=32), nullable=True),
        sa.Column(
            "name",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "description",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "criteria",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["academy_id"],
            ["academies.id"],
            name=op.f("fk_achievements_academy_id_academies"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_achievements")),
    )
    op.create_table(
        "courses",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("academy_id", sa.String(length=32), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column(
            "title",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "description",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.Column("level", sa.String(length=32), nullable=False),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.Column("publication_status", sa.String(length=16), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "publication_status IN ('draft', 'in-review', 'approved', 'published', 'archived')",
            name=op.f("ck_courses_publication_status"),
        ),
        sa.ForeignKeyConstraint(
            ["academy_id"],
            ["academies.id"],
            name=op.f("fk_courses_academy_id_academies"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_courses_created_by_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_courses")),
        sa.UniqueConstraint("academy_id", "slug", name=op.f("uq_courses_academy_id_slug")),
    )
    op.create_index(op.f("ix_courses_academy_id"), "courses", ["academy_id"], unique=False)
    op.create_table(
        "media_assets",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("content_type", sa.String(length=127), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("checksum_sha256", sa.String(length=64), nullable=False),
        sa.Column("duration_s", sa.Float(), nullable=True),
        sa.Column("sample_rate", sa.Integer(), nullable=True),
        sa.Column("visibility", sa.String(length=16), server_default="private", nullable=False),
        sa.Column("rights_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "kind IN ('audio', 'image', 'video', 'document')", name=op.f("ck_media_assets_kind")
        ),
        sa.CheckConstraint(
            "visibility IN ('private', 'unlisted', 'public')", name=op.f("ck_media_assets_visibility")
        ),
        sa.CheckConstraint(
            "owner_id IS NOT NULL OR rights_id IS NOT NULL",
            name=op.f("ck_media_assets_platform_media_requires_rights"),
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_media_assets_owner_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["rights_id"],
            ["content_rights.id"],
            name=op.f("fk_media_assets_rights_id_content_rights"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_media_assets")),
        sa.UniqueConstraint("storage_key", name=op.f("uq_media_assets_storage_key")),
    )
    op.create_index("ix_media_assets_owner_created", "media_assets", ["owner_id", "created_at"], unique=False)
    op.create_table(
        "profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=True),
        sa.Column("experience_level", sa.String(length=20), nullable=True),
        sa.Column(
            "goals",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("preferred_academy_id", sa.String(length=32), nullable=True),
        sa.Column("onboarding_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "experience_level IS NULL OR experience_level IN ('none', 'some', 'experienced', 'choir', 'instructor')",
            name=op.f("ck_profiles_experience"),
        ),
        sa.ForeignKeyConstraint(
            ["preferred_academy_id"],
            ["academies.id"],
            name=op.f("fk_profiles_preferred_academy_id_academies"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_profiles_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profiles")),
    )
    op.create_table(
        "lessons",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("course_id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column(
            "title",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "body",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("publication_status", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "publication_status IN ('draft', 'in-review', 'approved', 'published', 'archived')",
            name=op.f("ck_lessons_publication_status"),
        ),
        sa.ForeignKeyConstraint(
            ["course_id"], ["courses.id"], name=op.f("fk_lessons_course_id_courses"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lessons")),
        sa.UniqueConstraint("course_id", "slug", name=op.f("uq_lessons_course_id_slug")),
    )
    op.create_index(op.f("ix_lessons_course_id"), "lessons", ["course_id"], unique=False)
    op.create_table(
        "mezmur_versions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("mezmur_id", sa.Uuid(), nullable=False),
        sa.Column("version_label", sa.String(length=64), nullable=False),
        sa.Column("reference_audio_id", sa.Uuid(), nullable=True),
        sa.Column("rights_id", sa.Uuid(), nullable=True),
        sa.Column("tonic_midi", sa.Float(), nullable=True),
        sa.Column("tempo_bpm", sa.Float(), nullable=True),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "reference_audio_id IS NULL OR rights_id IS NOT NULL",
            name=op.f("ck_mezmur_versions_reference_requires_rights"),
        ),
        sa.ForeignKeyConstraint(
            ["mezmur_id"],
            ["mezmurs.id"],
            name=op.f("fk_mezmur_versions_mezmur_id_mezmurs"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reference_audio_id"],
            ["media_assets.id"],
            name=op.f("fk_mezmur_versions_reference_audio_id_media_assets"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["rights_id"],
            ["content_rights.id"],
            name=op.f("fk_mezmur_versions_rights_id_content_rights"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_mezmur_versions")),
        sa.UniqueConstraint(
            "mezmur_id", "version_label", name=op.f("uq_mezmur_versions_mezmur_id_version_label")
        ),
    )
    op.create_index(op.f("ix_mezmur_versions_mezmur_id"), "mezmur_versions", ["mezmur_id"], unique=False)
    op.create_index(
        "uq_mezmur_versions_one_current",
        "mezmur_versions",
        ["mezmur_id"],
        unique=True,
        postgresql_where=sa.text("is_current"),
    )
    op.create_table(
        "user_achievements",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("achievement_id", sa.String(length=64), nullable=False),
        sa.Column("awarded_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column(
            "evidence",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["achievement_id"],
            ["achievements.id"],
            name=op.f("fk_user_achievements_achievement_id_achievements"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_achievements_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "achievement_id", name=op.f("pk_user_achievements")),
    )
    op.create_table(
        "mezmur_lyrics",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("mezmur_version_id", sa.Uuid(), nullable=False),
        sa.Column("language", sa.String(length=8), nullable=False),
        sa.Column("script", sa.String(length=8), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("full_text", sa.Text(), nullable=False),
        sa.Column("rights_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "kind IN ('original', 'transliteration', 'translation')", name=op.f("ck_mezmur_lyrics_kind")
        ),
        sa.CheckConstraint("language IN ('am', 'gez', 'en')", name=op.f("ck_mezmur_lyrics_language")),
        sa.CheckConstraint("script IN ('Ethi', 'Latn')", name=op.f("ck_mezmur_lyrics_script")),
        sa.ForeignKeyConstraint(
            ["mezmur_version_id"],
            ["mezmur_versions.id"],
            name=op.f("fk_mezmur_lyrics_mezmur_version_id_mezmur_versions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["rights_id"],
            ["content_rights.id"],
            name=op.f("fk_mezmur_lyrics_rights_id_content_rights"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_mezmur_lyrics")),
        sa.UniqueConstraint(
            "mezmur_version_id",
            "language",
            "kind",
            name=op.f("uq_mezmur_lyrics_mezmur_version_id_language_kind"),
        ),
    )
    op.create_table(
        "reference_pitch_contours",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("mezmur_version_id", sa.Uuid(), nullable=True),
        sa.Column("media_asset_id", sa.Uuid(), nullable=False),
        sa.Column("algorithm_id", sa.Uuid(), nullable=False),
        sa.Column("sample_rate", sa.Integer(), nullable=False),
        sa.Column("hop_length", sa.Integer(), nullable=False),
        sa.Column("frame_count", sa.Integer(), nullable=False),
        sa.Column("data_storage_key", sa.String(length=512), nullable=False),
        sa.Column(
            "summary",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("superseded_by_id", sa.Uuid(), nullable=True),
        sa.ForeignKeyConstraint(
            ["algorithm_id"],
            ["analysis_algorithms.id"],
            name=op.f("fk_reference_pitch_contours_algorithm_id_analysis_algorithms"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["media_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_reference_pitch_contours_media_asset_id_media_assets"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["mezmur_version_id"],
            ["mezmur_versions.id"],
            name=op.f("fk_reference_pitch_contours_mezmur_version_id_mezmur_versions"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["superseded_by_id"],
            ["reference_pitch_contours.id"],
            name=op.f("fk_reference_pitch_contours_superseded_by_id_reference_pitch_contours"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reference_pitch_contours")),
    )
    op.create_index(
        op.f("ix_reference_pitch_contours_mezmur_version_id"),
        "reference_pitch_contours",
        ["mezmur_version_id"],
        unique=False,
    )
    op.create_table(
        "exercises",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column(
            "config",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("reference_contour_id", sa.Uuid(), nullable=True),
        sa.Column("rhythm_pattern_id", sa.Uuid(), nullable=True),
        sa.Column("scoring_algorithm_id", sa.Uuid(), nullable=True),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('pitch-match', 'sing-along', 'rhythm', 'tuning', 'listening', 'range-test')",
            name=op.f("ck_exercises_kind"),
        ),
        sa.ForeignKeyConstraint(
            ["lesson_id"], ["lessons.id"], name=op.f("fk_exercises_lesson_id_lessons"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["reference_contour_id"],
            ["reference_pitch_contours.id"],
            name=op.f("fk_exercises_reference_contour_id_reference_pitch_contours"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["rhythm_pattern_id"],
            ["rhythm_patterns.id"],
            name=op.f("fk_exercises_rhythm_pattern_id_rhythm_patterns"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["scoring_algorithm_id"],
            ["analysis_algorithms.id"],
            name=op.f("fk_exercises_scoring_algorithm_id_analysis_algorithms"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exercises")),
    )
    op.create_index(op.f("ix_exercises_lesson_id"), "exercises", ["lesson_id"], unique=False)
    op.create_table(
        "lyric_segments",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("lyrics_id", sa.Uuid(), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("start_s", sa.Float(), nullable=False),
        sa.Column("end_s", sa.Float(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.CheckConstraint("start_s >= 0 AND end_s > start_s", name=op.f("ck_lyric_segments_timing")),
        sa.ForeignKeyConstraint(
            ["lyrics_id"],
            ["mezmur_lyrics.id"],
            name=op.f("fk_lyric_segments_lyrics_id_mezmur_lyrics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lyric_segments")),
        sa.UniqueConstraint("lyrics_id", "seq", name=op.f("uq_lyric_segments_lyrics_id_seq")),
    )
    op.create_table(
        "practice_sessions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("academy_id", sa.String(length=32), nullable=True),
        sa.Column("exercise_id", sa.Uuid(), nullable=True),
        sa.Column("mezmur_version_id", sa.Uuid(), nullable=True),
        sa.Column("reference_contour_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("client_sample_rate", sa.Integer(), nullable=True),
        sa.Column("input_device_label", sa.String(length=255), nullable=True),
        sa.Column("latency_ms", sa.Float(), nullable=True),
        sa.Column("latency_source", sa.String(length=32), nullable=True),
        sa.Column("recording_asset_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "status IN ('in-progress', 'completed', 'abandoned')", name=op.f("ck_practice_sessions_status")
        ),
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at", name=op.f("ck_practice_sessions_timing")
        ),
        sa.ForeignKeyConstraint(
            ["academy_id"],
            ["academies.id"],
            name=op.f("fk_practice_sessions_academy_id_academies"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["exercise_id"],
            ["exercises.id"],
            name=op.f("fk_practice_sessions_exercise_id_exercises"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["mezmur_version_id"],
            ["mezmur_versions.id"],
            name=op.f("fk_practice_sessions_mezmur_version_id_mezmur_versions"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recording_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_practice_sessions_recording_asset_id_media_assets"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reference_contour_id"],
            ["reference_pitch_contours.id"],
            name=op.f("fk_practice_sessions_reference_contour_id_reference_pitch_contours"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_practice_sessions_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practice_sessions")),
    )
    op.create_index(
        "ix_practice_sessions_user_started", "practice_sessions", ["user_id", "started_at"], unique=False
    )
    op.create_table(
        "instructor_reviews",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("instructor_id", sa.Uuid(), nullable=False),
        sa.Column(
            "comments",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("rating", sa.SmallInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "rating IS NULL OR rating BETWEEN 1 AND 5", name=op.f("ck_instructor_reviews_rating")
        ),
        sa.ForeignKeyConstraint(
            ["instructor_id"],
            ["users.id"],
            name=op.f("fk_instructor_reviews_instructor_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["learner_id"],
            ["users.id"],
            name=op.f("fk_instructor_reviews_learner_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["practice_sessions.id"],
            name=op.f("fk_instructor_reviews_session_id_practice_sessions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_instructor_reviews")),
    )
    op.create_index(
        op.f("ix_instructor_reviews_instructor_id"), "instructor_reviews", ["instructor_id"], unique=False
    )
    op.create_index(
        op.f("ix_instructor_reviews_learner_id"), "instructor_reviews", ["learner_id"], unique=False
    )
    op.create_index(
        op.f("ix_instructor_reviews_session_id"), "instructor_reviews", ["session_id"], unique=False
    )
    op.create_table(
        "performance_metrics",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("scoring_algorithm_id", sa.Uuid(), nullable=False),
        sa.Column("overall", sa.Float(), nullable=False),
        sa.Column(
            "dimensions",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("coverage", sa.Float(), nullable=False),
        sa.Column("computed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("coverage >= 0 AND coverage <= 1", name=op.f("ck_performance_metrics_coverage")),
        sa.CheckConstraint("overall >= 0 AND overall <= 100", name=op.f("ck_performance_metrics_overall")),
        sa.ForeignKeyConstraint(
            ["scoring_algorithm_id"],
            ["analysis_algorithms.id"],
            name=op.f("fk_performance_metrics_scoring_algorithm_id_analysis_algorithms"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["practice_sessions.id"],
            name=op.f("fk_performance_metrics_session_id_practice_sessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_performance_metrics_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_performance_metrics")),
    )
    op.create_index(
        op.f("ix_performance_metrics_session_id"), "performance_metrics", ["session_id"], unique=False
    )
    op.create_index(op.f("ix_performance_metrics_user_id"), "performance_metrics", ["user_id"], unique=False)
    op.create_table(
        "mistake_events",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("metric_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("start_s", sa.Float(), nullable=False),
        sa.Column("end_s", sa.Float(), nullable=False),
        sa.Column("magnitude", sa.Float(), nullable=False),
        sa.Column(
            "detail",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.CheckConstraint("end_s >= start_s", name=op.f("ck_mistake_events_timing")),
        sa.ForeignKeyConstraint(
            ["metric_id"],
            ["performance_metrics.id"],
            name=op.f("fk_mistake_events_metric_id_performance_metrics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["practice_sessions.id"],
            name=op.f("fk_mistake_events_session_id_practice_sessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_mistake_events_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_mistake_events")),
    )
    op.create_index(op.f("ix_mistake_events_session_id"), "mistake_events", ["session_id"], unique=False)


def downgrade() -> None:
    # Generated from SQLAlchemy models (alembic --autogenerate), then reviewed.
    op.drop_index(op.f("ix_mistake_events_session_id"), table_name="mistake_events")
    op.drop_table("mistake_events")
    op.drop_index(op.f("ix_performance_metrics_user_id"), table_name="performance_metrics")
    op.drop_index(op.f("ix_performance_metrics_session_id"), table_name="performance_metrics")
    op.drop_table("performance_metrics")
    op.drop_index(op.f("ix_instructor_reviews_session_id"), table_name="instructor_reviews")
    op.drop_index(op.f("ix_instructor_reviews_learner_id"), table_name="instructor_reviews")
    op.drop_index(op.f("ix_instructor_reviews_instructor_id"), table_name="instructor_reviews")
    op.drop_table("instructor_reviews")
    op.drop_index("ix_practice_sessions_user_started", table_name="practice_sessions")
    op.drop_table("practice_sessions")
    op.drop_table("lyric_segments")
    op.drop_index(op.f("ix_exercises_lesson_id"), table_name="exercises")
    op.drop_table("exercises")
    op.drop_index(
        op.f("ix_reference_pitch_contours_mezmur_version_id"), table_name="reference_pitch_contours"
    )
    op.drop_table("reference_pitch_contours")
    op.drop_table("mezmur_lyrics")
    op.drop_table("user_achievements")
    op.drop_index(
        "uq_mezmur_versions_one_current", table_name="mezmur_versions", postgresql_where=sa.text("is_current")
    )
    op.drop_index(op.f("ix_mezmur_versions_mezmur_id"), table_name="mezmur_versions")
    op.drop_table("mezmur_versions")
    op.drop_index(op.f("ix_lessons_course_id"), table_name="lessons")
    op.drop_table("lessons")
    op.drop_table("profiles")
    op.drop_index("ix_media_assets_owner_created", table_name="media_assets")
    op.drop_table("media_assets")
    op.drop_index(op.f("ix_courses_academy_id"), table_name="courses")
    op.drop_table("courses")
    op.drop_table("achievements")
    op.drop_index("ix_vocal_profiles_user_measured", table_name="vocal_profiles")
    op.drop_table("vocal_profiles")
    op.drop_table("user_roles")
    op.drop_table("user_preferences")
    op.drop_index(op.f("ix_rhythm_patterns_instrument_id"), table_name="rhythm_patterns")
    op.drop_table("rhythm_patterns")
    op.drop_index("ix_recommendations_user_created", table_name="recommendations")
    op.drop_table("recommendations")
    op.drop_index("ix_publication_events_entity", table_name="publication_events")
    op.drop_table("publication_events")
    op.drop_index("ix_processing_jobs_status_queued", table_name="processing_jobs")
    op.drop_index("ix_processing_jobs_owner_created", table_name="processing_jobs")
    op.drop_table("processing_jobs")
    op.drop_index(
        op.f("ix_instrument_tuning_profiles_instrument_id"), table_name="instrument_tuning_profiles"
    )
    op.drop_table("instrument_tuning_profiles")
    op.drop_table("favorites")
    op.drop_table("content_rights")
    op.drop_index("ix_audit_events_entity", table_name="audit_events")
    op.drop_table("audit_events")
    op.drop_table("academies")
    op.drop_table("users")
    op.drop_table("mezmurs")
    op.drop_table("learning_pathways")
    op.drop_table("instruments")
    op.drop_table("analysis_algorithms")
