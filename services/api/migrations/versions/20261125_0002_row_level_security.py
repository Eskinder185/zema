"""Row-level security, immutability and append-only triggers.

Policies read transaction-local settings applied by zema_api.db:
  zema.user_id  — UUID of the authenticated user ('' when anonymous)
  zema.system   — 'on' for trusted server contexts (worker, seeding, provisioning)

FORCE ROW LEVEL SECURITY is used so policies also apply to the table owner
(the API's database role in single-role deployments).

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-25
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: table -> column holding the owning user id
OWNED_TABLES: dict[str, str] = {
    "users": "id",
    "profiles": "user_id",
    "user_preferences": "user_id",
    "vocal_profiles": "user_id",
    "practice_sessions": "user_id",
    "performance_metrics": "user_id",
    "mistake_events": "user_id",
    "recommendations": "user_id",
    "user_achievements": "user_id",
    "favorites": "user_id",
    "processing_jobs": "owner_id",
}

HELPERS = """
CREATE OR REPLACE FUNCTION zema_current_user_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('zema.user_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION zema_is_system() RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('zema.system', true), '') = 'on' $$;

CREATE OR REPLACE FUNCTION zema_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: rows are immutable', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

-- Reference contours are immutable except for linking a superseding re-analysis.
CREATE OR REPLACE FUNCTION zema_contour_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'superseded_by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'superseded_by_id') THEN
    RAISE EXCEPTION 'reference_pitch_contours rows are immutable; create a new version instead'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
"""


def upgrade() -> None:
    op.execute(HELPERS)
    for table, column in OWNED_TABLES.items():
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY {table}_owner ON {table} "
            f"USING (zema_is_system() OR {column} = zema_current_user_id()) "
            f"WITH CHECK (zema_is_system() OR {column} = zema_current_user_id())"
        )

    # Roles: users may read their own roles; only system contexts grant/revoke.
    op.execute("ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE user_roles FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY user_roles_read ON user_roles FOR SELECT USING (zema_is_system() OR user_id = zema_current_user_id())"
    )
    op.execute(
        "CREATE POLICY user_roles_write ON user_roles FOR ALL USING (zema_is_system()) WITH CHECK (zema_is_system())"
    )

    # Media: owners manage their own; platform media (owner NULL) is readable when public.
    op.execute("ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE media_assets FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY media_assets_read ON media_assets FOR SELECT USING ("
        "zema_is_system() OR owner_id = zema_current_user_id() OR (owner_id IS NULL AND visibility = 'public'))"
    )
    op.execute(
        "CREATE POLICY media_assets_write ON media_assets FOR ALL "
        "USING (zema_is_system() OR owner_id = zema_current_user_id()) "
        "WITH CHECK (zema_is_system() OR owner_id = zema_current_user_id())"
    )

    # Instructor reviews: visible to the learner and the reviewing instructor.
    op.execute("ALTER TABLE instructor_reviews ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE instructor_reviews FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY instructor_reviews_access ON instructor_reviews "
        "USING (zema_is_system() OR learner_id = zema_current_user_id() OR instructor_id = zema_current_user_id()) "
        "WITH CHECK (zema_is_system() OR instructor_id = zema_current_user_id())"
    )

    # Audit trail: anyone may append; only system contexts may read.
    op.execute("ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE audit_events FORCE ROW LEVEL SECURITY")
    op.execute("CREATE POLICY audit_events_insert ON audit_events FOR INSERT WITH CHECK (true)")
    op.execute("CREATE POLICY audit_events_read ON audit_events FOR SELECT USING (zema_is_system())")

    # Historic results are immutable (DATA_MODEL.md §5).
    op.execute(
        "CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events "
        "FOR EACH ROW EXECUTE FUNCTION zema_forbid_change()"
    )
    op.execute(
        "CREATE TRIGGER performance_metrics_immutable BEFORE UPDATE ON performance_metrics "
        "FOR EACH ROW EXECUTE FUNCTION zema_forbid_change()"
    )
    op.execute(
        "CREATE TRIGGER reference_contours_guard BEFORE UPDATE ON reference_pitch_contours "
        "FOR EACH ROW EXECUTE FUNCTION zema_contour_guard()"
    )
    op.execute(
        "CREATE TRIGGER reference_contours_no_delete BEFORE DELETE ON reference_pitch_contours "
        "FOR EACH ROW EXECUTE FUNCTION zema_forbid_change()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS reference_contours_no_delete ON reference_pitch_contours")
    op.execute("DROP TRIGGER IF EXISTS reference_contours_guard ON reference_pitch_contours")
    op.execute("DROP TRIGGER IF EXISTS performance_metrics_immutable ON performance_metrics")
    op.execute("DROP TRIGGER IF EXISTS audit_events_append_only ON audit_events")
    tables = [*OWNED_TABLES, "user_roles", "media_assets", "instructor_reviews", "audit_events"]
    for table in tables:
        op.execute(f"DROP POLICY IF EXISTS {table}_owner ON {table}")
    for policy, table in [
        ("user_roles_read", "user_roles"),
        ("user_roles_write", "user_roles"),
        ("media_assets_read", "media_assets"),
        ("media_assets_write", "media_assets"),
        ("instructor_reviews_access", "instructor_reviews"),
        ("audit_events_insert", "audit_events"),
        ("audit_events_read", "audit_events"),
    ]:
        op.execute(f"DROP POLICY IF EXISTS {policy} ON {table}")
    for table in tables:
        op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    op.execute("DROP FUNCTION IF EXISTS zema_contour_guard()")
    op.execute("DROP FUNCTION IF EXISTS zema_forbid_change()")
    op.execute("DROP FUNCTION IF EXISTS zema_is_system()")
    op.execute("DROP FUNCTION IF EXISTS zema_current_user_id()")
