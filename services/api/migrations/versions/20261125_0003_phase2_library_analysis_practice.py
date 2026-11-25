"""phase2 library analysis practice

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-25 23:02:38.470797+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "library_items",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("media_asset_id", sa.Uuid(), nullable=True),
        sa.Column("playback_asset_id", sa.Uuid(), nullable=True),
        sa.Column("title_am", sa.String(length=300), nullable=True),
        sa.Column("title_en", sa.String(length=300), nullable=True),
        sa.Column(
            "alt_titles",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("transliteration", sa.String(length=300), nullable=True),
        sa.Column("performer", sa.String(length=200), nullable=True),
        sa.Column("language", sa.String(length=16), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=True),
        sa.Column("difficulty", sa.SmallInteger(), nullable=True),
        sa.Column("context", sa.String(length=24), server_default="unspecified", nullable=False),
        sa.Column("source_attribution", sa.Text(), nullable=True),
        sa.Column("external_url", sa.String(length=500), nullable=True),
        sa.Column("rights_status", sa.String(length=24), server_default="unknown", nullable=False),
        sa.Column(
            "lyrics",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("teacher_notes", sa.Text(), nullable=True),
        sa.Column("adaptation_allowed", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("visibility", sa.String(length=24), server_default="private", nullable=False),
        sa.Column("processing_status", sa.String(length=16), server_default="none", nullable=False),
        sa.Column("latest_analysis_id", sa.Uuid(), nullable=True),
        sa.Column("latest_job_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "context IN ('devotional-mezmur', 'liturgical-zema', 'other', 'unspecified')",
            name=op.f("ck_library_items_context"),
        ),
        sa.CheckConstraint(
            "processing_status IN ('none', 'queued', 'processing', 'ready', 'unreliable', 'failed')",
            name=op.f("ck_library_items_processing_status"),
        ),
        sa.CheckConstraint(
            "rights_status IN ('own-recording', 'permission-granted', 'public-domain', 'personal-use-only', 'unknown')",
            name=op.f("ck_library_items_rights_status"),
        ),
        sa.CheckConstraint(
            "visibility IN ('private', 'submitted-for-review')", name=op.f("ck_library_items_visibility")
        ),
        sa.CheckConstraint(
            "difficulty IS NULL OR difficulty BETWEEN 1 AND 5", name=op.f("ck_library_items_difficulty")
        ),
        sa.CheckConstraint(
            "media_asset_id IS NOT NULL OR external_url IS NOT NULL",
            name=op.f("ck_library_items_has_media_or_link"),
        ),
        sa.ForeignKeyConstraint(
            ["latest_analysis_id"],
            ["reference_pitch_contours.id"],
            name=op.f("fk_library_items_latest_analysis_id_reference_pitch_contours"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["latest_job_id"],
            ["processing_jobs.id"],
            name=op.f("fk_library_items_latest_job_id_processing_jobs"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["media_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_library_items_media_asset_id_media_assets"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_library_items_owner_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["playback_asset_id"],
            ["media_assets.id"],
            name=op.f("fk_library_items_playback_asset_id_media_assets"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_library_items")),
    )
    op.create_index(
        "ix_library_items_owner_created", "library_items", ["owner_id", "created_at"], unique=False
    )
    op.create_table(
        "reference_melody_versions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("contour_id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("parent_version", sa.Integer(), nullable=True),
        sa.Column("label", sa.String(length=120), nullable=True),
        sa.Column("variant_label", sa.String(length=120), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="draft", nullable=False),
        sa.Column(
            "operations",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "status IN ('draft', 'approved')", name=op.f("ck_reference_melody_versions_status")
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["users.id"],
            name=op.f("fk_reference_melody_versions_approved_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["contour_id"],
            ["reference_pitch_contours.id"],
            name=op.f("fk_reference_melody_versions_contour_id_reference_pitch_contours"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_reference_melody_versions_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_reference_melody_versions_owner_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reference_melody_versions")),
        sa.UniqueConstraint(
            "contour_id", "version", name=op.f("uq_reference_melody_versions_contour_id_version")
        ),
    )
    op.create_index(
        op.f("ix_reference_melody_versions_owner_id"), "reference_melody_versions", ["owner_id"], unique=False
    )
    op.add_column(
        "media_assets", sa.Column("variant", sa.String(length=16), server_default="original", nullable=False)
    )
    op.add_column("media_assets", sa.Column("derived_from_id", sa.Uuid(), nullable=True))
    op.add_column("media_assets", sa.Column("original_filename", sa.String(length=255), nullable=True))
    op.create_index(
        "uq_media_assets_owner_checksum",
        "media_assets",
        ["owner_id", "checksum_sha256"],
        unique=True,
        postgresql_where=sa.text("variant = 'original' AND deleted_at IS NULL AND owner_id IS NOT NULL"),
    )
    op.create_foreign_key(
        op.f("fk_media_assets_derived_from_id_media_assets"),
        "media_assets",
        "media_assets",
        ["derived_from_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.add_column(
        "performance_metrics",
        sa.Column("status", sa.String(length=24), server_default="scored", nullable=False),
    )
    op.add_column(
        "performance_metrics",
        sa.Column(
            "reasons",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
    )
    op.alter_column(
        "performance_metrics", "overall", existing_type=sa.DOUBLE_PRECISION(precision=53), nullable=True
    )
    op.add_column("practice_sessions", sa.Column("library_item_id", sa.Uuid(), nullable=True))
    op.add_column("practice_sessions", sa.Column("melody_version_id", sa.Uuid(), nullable=True))
    op.add_column("practice_sessions", sa.Column("exercise_key", sa.String(length=64), nullable=True))
    op.add_column("practice_sessions", sa.Column("mode", sa.String(length=16), nullable=True))
    op.add_column(
        "practice_sessions",
        sa.Column("transposition_semitones", sa.Float(), server_default="0", nullable=False),
    )
    op.add_column("practice_sessions", sa.Column("speed", sa.Float(), server_default="1", nullable=False))
    op.add_column("practice_sessions", sa.Column("scoring_config_hash", sa.String(length=32), nullable=True))
    op.create_index(
        op.f("ix_practice_sessions_scoring_config_hash"),
        "practice_sessions",
        ["scoring_config_hash"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_practice_sessions_library_item_id_library_items"),
        "practice_sessions",
        "library_items",
        ["library_item_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        op.f("fk_practice_sessions_melody_version_id_reference_melody_versions"),
        "practice_sessions",
        "reference_melody_versions",
        ["melody_version_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.add_column(
        "processing_jobs", sa.Column("progress", sa.SmallInteger(), server_default="0", nullable=False)
    )
    op.add_column("processing_jobs", sa.Column("stage", sa.String(length=48), nullable=True))
    op.add_column(
        "processing_jobs", sa.Column("cancel_requested", sa.Boolean(), server_default="false", nullable=False)
    )
    op.add_column("processing_jobs", sa.Column("idempotency_key", sa.String(length=128), nullable=True))
    op.add_column("processing_jobs", sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("processing_jobs", sa.Column("dead_lettered_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        "uq_processing_jobs_idempotency",
        "processing_jobs",
        ["owner_id", "idempotency_key"],
        unique=True,
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )
    op.add_column("reference_pitch_contours", sa.Column("owner_id", sa.Uuid(), nullable=True))
    op.add_column("reference_pitch_contours", sa.Column("config_hash", sa.String(length=32), nullable=True))
    op.add_column(
        "reference_pitch_contours",
        sa.Column("reliable", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column(
        "reference_pitch_contours",
        sa.Column(
            "verification_status", sa.String(length=24), server_default="automatic-unverified", nullable=False
        ),
    )
    op.add_column(
        "reference_pitch_contours",
        sa.Column(
            "report",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
    )
    op.add_column(
        "reference_pitch_contours", sa.Column("waveform_storage_key", sa.String(length=512), nullable=True)
    )
    op.create_index(
        op.f("ix_reference_pitch_contours_owner_id"), "reference_pitch_contours", ["owner_id"], unique=False
    )
    op.create_foreign_key(
        op.f("fk_reference_pitch_contours_owner_id_users"),
        "reference_pitch_contours",
        "users",
        ["owner_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.add_column("vocal_profiles", sa.Column("comfortable_low_midi", sa.SmallInteger(), nullable=True))
    op.add_column("vocal_profiles", sa.Column("comfortable_high_midi", sa.SmallInteger(), nullable=True))
    op.add_column("vocal_profiles", sa.Column("speaking_midi", sa.Float(), nullable=True))
    op.add_column("vocal_profiles", sa.Column("stability_cents", sa.Float(), nullable=True))
    op.add_column("vocal_profiles", sa.Column("matching_error_cents", sa.Float(), nullable=True))
    op.add_column(
        "vocal_profiles",
        sa.Column(
            "details",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
    )

    # --- Hand-written: CHECK constraints on existing tables (not detected by autogenerate)
    op.create_check_constraint(
        "variant", "media_assets", "variant IN ('original', 'playback', 'recording', 'artifact')"
    )
    op.drop_constraint("overall", "performance_metrics", type_="check")
    op.create_check_constraint(
        "overall", "performance_metrics", "overall IS NULL OR (overall >= 0 AND overall <= 100)"
    )
    op.create_check_constraint(
        "status", "performance_metrics", "status IN ('scored', 'insufficient-evidence')"
    )
    op.create_check_constraint(
        "scored_has_overall", "performance_metrics", "status <> 'scored' OR overall IS NOT NULL"
    )
    op.create_check_constraint(
        "verification",
        "reference_pitch_contours",
        "verification_status IN ('automatic-unverified', 'reviewed', 'approved')",
    )

    # --- Hand-written: row-level security for private imports and analyses
    for table in ("library_items", "reference_melody_versions"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY {table}_owner ON {table} "
            "USING (zema_is_system() OR owner_id = zema_current_user_id()) "
            "WITH CHECK (zema_is_system() OR owner_id = zema_current_user_id())"
        )
    op.execute("ALTER TABLE reference_pitch_contours ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE reference_pitch_contours FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY reference_pitch_contours_read ON reference_pitch_contours FOR SELECT "
        "USING (zema_is_system() OR owner_id IS NULL OR owner_id = zema_current_user_id())"
    )
    op.execute(
        "CREATE POLICY reference_pitch_contours_write ON reference_pitch_contours FOR ALL "
        "USING (zema_is_system() OR owner_id = zema_current_user_id()) "
        "WITH CHECK (zema_is_system() OR owner_id = zema_current_user_id())"
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS reference_pitch_contours_write ON reference_pitch_contours")
    op.execute("DROP POLICY IF EXISTS reference_pitch_contours_read ON reference_pitch_contours")
    op.execute("ALTER TABLE reference_pitch_contours NO FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE reference_pitch_contours DISABLE ROW LEVEL SECURITY")
    op.drop_constraint("verification", "reference_pitch_contours", type_="check")
    op.drop_constraint("scored_has_overall", "performance_metrics", type_="check")
    op.drop_constraint("status", "performance_metrics", type_="check")
    op.drop_constraint("overall", "performance_metrics", type_="check")
    # Data changes must run in the system RLS context (FORCE RLS applies to the migration role too).
    op.execute("SELECT set_config('zema.system', 'on', true)")
    op.execute(
        "DELETE FROM mistake_events WHERE metric_id IN (SELECT id FROM performance_metrics WHERE overall IS NULL)"
    )
    op.execute("DELETE FROM performance_metrics WHERE overall IS NULL")
    op.create_check_constraint("overall", "performance_metrics", "overall >= 0 AND overall <= 100")
    op.drop_constraint("variant", "media_assets", type_="check")
    op.drop_column("vocal_profiles", "details")
    op.drop_column("vocal_profiles", "matching_error_cents")
    op.drop_column("vocal_profiles", "stability_cents")
    op.drop_column("vocal_profiles", "speaking_midi")
    op.drop_column("vocal_profiles", "comfortable_high_midi")
    op.drop_column("vocal_profiles", "comfortable_low_midi")
    op.drop_constraint(
        op.f("fk_reference_pitch_contours_owner_id_users"), "reference_pitch_contours", type_="foreignkey"
    )
    op.drop_index(op.f("ix_reference_pitch_contours_owner_id"), table_name="reference_pitch_contours")
    op.drop_column("reference_pitch_contours", "waveform_storage_key")
    op.drop_column("reference_pitch_contours", "report")
    op.drop_column("reference_pitch_contours", "verification_status")
    op.drop_column("reference_pitch_contours", "reliable")
    op.drop_column("reference_pitch_contours", "config_hash")
    op.drop_column("reference_pitch_contours", "owner_id")
    op.drop_index(
        "uq_processing_jobs_idempotency",
        table_name="processing_jobs",
        postgresql_where=sa.text("idempotency_key IS NOT NULL"),
    )
    op.drop_column("processing_jobs", "dead_lettered_at")
    op.drop_column("processing_jobs", "next_attempt_at")
    op.drop_column("processing_jobs", "idempotency_key")
    op.drop_column("processing_jobs", "cancel_requested")
    op.drop_column("processing_jobs", "stage")
    op.drop_column("processing_jobs", "progress")
    op.drop_constraint(
        op.f("fk_practice_sessions_melody_version_id_reference_melody_versions"),
        "practice_sessions",
        type_="foreignkey",
    )
    op.drop_constraint(
        op.f("fk_practice_sessions_library_item_id_library_items"), "practice_sessions", type_="foreignkey"
    )
    op.drop_index(op.f("ix_practice_sessions_scoring_config_hash"), table_name="practice_sessions")
    op.drop_column("practice_sessions", "scoring_config_hash")
    op.drop_column("practice_sessions", "speed")
    op.drop_column("practice_sessions", "transposition_semitones")
    op.drop_column("practice_sessions", "mode")
    op.drop_column("practice_sessions", "exercise_key")
    op.drop_column("practice_sessions", "melody_version_id")
    op.drop_column("practice_sessions", "library_item_id")
    op.alter_column(
        "performance_metrics", "overall", existing_type=sa.DOUBLE_PRECISION(precision=53), nullable=False
    )
    op.drop_column("performance_metrics", "reasons")
    op.drop_column("performance_metrics", "status")
    op.drop_constraint(
        op.f("fk_media_assets_derived_from_id_media_assets"), "media_assets", type_="foreignkey"
    )
    op.drop_index(
        "uq_media_assets_owner_checksum",
        table_name="media_assets",
        postgresql_where=sa.text("variant = 'original' AND deleted_at IS NULL AND owner_id IS NOT NULL"),
    )
    op.drop_column("media_assets", "original_filename")
    op.drop_column("media_assets", "derived_from_id")
    op.drop_column("media_assets", "variant")
    op.drop_index(op.f("ix_reference_melody_versions_owner_id"), table_name="reference_melody_versions")
    op.drop_table("reference_melody_versions")
    op.drop_index("ix_library_items_owner_created", table_name="library_items")
    op.drop_table("library_items")
