"""phase4 content workflow studio sharing ai

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-26 04:28:29.308726+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


NEW_STATES = (
    "draft",
    "processing",
    "needs-technical-review",
    "needs-content-review",
    "approved",
    "published",
    "archived",
    "rejected",
)
OLD_STATES = ("draft", "in-review", "approved", "published", "archived")
NEW_ROLES = ("learner", "instructor", "content-editor", "reviewer", "admin")
OLD_ROLES = ("learner", "instructor", "content-editor", "admin")
PUBLICATION_TABLES = ("courses", "learning_pathways", "lessons", "mezmurs")
ENTITY_NEW = ("course", "lesson", "mezmur", "learning_pathway", "rhythm_pattern", "content_item")
ENTITY_OLD = ("course", "lesson", "mezmur", "learning_pathway", "rhythm_pattern")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def _swap_checks(
    states: tuple[str, ...], roles: tuple[str, ...], entities: tuple[str, ...], migrate_rows: str
) -> None:
    constraints = [(f"ck_{t}_publication_status", t) for t in PUBLICATION_TABLES]
    constraints += [
        ("ck_publication_events_to_status", "publication_events"),
        ("ck_publication_events_entity_type", "publication_events"),
        ("ck_user_roles_role", "user_roles"),
    ]
    for name, table in constraints:
        op.drop_constraint(op.f(name), table, type_="check")
    if migrate_rows == "up":
        for table in PUBLICATION_TABLES:
            op.execute(
                f"UPDATE {table} SET publication_status = 'needs-content-review' WHERE publication_status = 'in-review'"  # noqa: S608
            )
        op.execute(
            "UPDATE publication_events SET to_status = 'needs-content-review' WHERE to_status = 'in-review'"
        )
        op.execute(
            "UPDATE publication_events SET from_status = 'needs-content-review' WHERE from_status = 'in-review'"
        )
    else:
        mapping = "CASE WHEN {c} IN ('processing', 'needs-technical-review', 'needs-content-review') THEN 'in-review' WHEN {c} = 'rejected' THEN 'draft' ELSE {c} END"
        for table in PUBLICATION_TABLES:
            op.execute(f"UPDATE {table} SET publication_status = {mapping.format(c='publication_status')}")  # noqa: S608
        op.execute(f"UPDATE publication_events SET to_status = {mapping.format(c='to_status')}")  # noqa: S608
        op.execute(
            f"UPDATE publication_events SET from_status = {mapping.format(c='from_status')} WHERE from_status IS NOT NULL"  # noqa: S608
        )
        op.execute("DELETE FROM publication_events WHERE entity_type = 'content_item'")
        op.execute(
            "SELECT set_config('zema.system', 'on', true)"
        )  # user_roles is FORCE-RLS: cleanup runs as system
        op.execute("DELETE FROM user_roles WHERE role = 'reviewer'")
    for table in PUBLICATION_TABLES:
        op.create_check_constraint(
            op.f(f"ck_{table}_publication_status"), table, _in("publication_status", states)
        )
    op.create_check_constraint(
        op.f("ck_publication_events_to_status"), "publication_events", _in("to_status", states)
    )
    op.create_check_constraint(
        op.f("ck_publication_events_entity_type"), "publication_events", _in("entity_type", entities)
    )
    op.create_check_constraint(op.f("ck_user_roles_role"), "user_roles", _in("role", roles))


HELPERS = """
CREATE OR REPLACE FUNCTION zema_has_role(wanted text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT zema_is_system() OR EXISTS (
    SELECT 1 FROM user_roles r WHERE r.user_id = zema_current_user_id() AND r.role IN (wanted, 'admin'))
$$;

-- Append-only rows; deletes only from trusted system contexts (account deletion cascades).
CREATE OR REPLACE FUNCTION zema_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND zema_is_system() THEN RETURN OLD; END IF;
  RAISE EXCEPTION '% on % is not allowed: rows are append-only', TG_OP, TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END $$;

-- Workflow guard: the state machine, role requirements and review evidence are enforced here, below the API.
CREATE OR REPLACE FUNCTION zema_content_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  me uuid := zema_current_user_id();
  sys boolean := zema_is_system();
  ver record;
  need_audio boolean;
BEGIN
  IF NEW.owner_id <> OLD.owner_id OR NEW.kind <> OLD.kind OR NEW.slug <> OLD.slug THEN
    RAISE EXCEPTION 'owner, kind and slug of content cannot change' USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.current_version <> OLD.current_version THEN
    IF NOT (NEW.state = 'draft' OR sys) THEN
      RAISE EXCEPTION 'new versions can only be created while the item is a draft' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.current_version <> OLD.current_version + 1 THEN
      RAISE EXCEPTION 'version numbers must increase by one' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  IF NEW.state = OLD.state THEN
    IF NEW.published_version IS DISTINCT FROM OLD.published_version AND NOT sys THEN
      RAISE EXCEPTION 'published_version changes only on publication' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.publish_at IS DISTINCT FROM OLD.publish_at AND NOT sys
       AND NOT (zema_has_role('content-editor')) THEN
      RAISE EXCEPTION 'only content editors schedule publication' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF sys AND NOT (OLD.state = 'draft' AND NEW.state = 'published') AND NOT (OLD.state = 'approved' AND NEW.state = 'published') THEN
    RETURN NEW;  -- trusted worker/system transitions (e.g. processing -> needs-technical-review)
  END IF;

  IF (OLD.state, NEW.state) IN (('draft','needs-technical-review'), ('draft','processing')) THEN
    IF NOT (me = OLD.owner_id OR zema_has_role('content-editor')) THEN
      RAISE EXCEPTION 'only the owner or a content editor can submit' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF (OLD.state, NEW.state) = ('processing','draft') THEN
    IF NOT (me = OLD.owner_id OR zema_has_role('content-editor')) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF (OLD.state, NEW.state) IN (('needs-technical-review','needs-content-review'), ('needs-technical-review','draft'),
        ('needs-technical-review','rejected'), ('needs-content-review','approved'),
        ('needs-content-review','draft'), ('needs-content-review','rejected')) THEN
    IF NOT zema_has_role('reviewer') THEN
      RAISE EXCEPTION 'only reviewers can move content through review' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF me = OLD.owner_id THEN
      RAISE EXCEPTION 'reviewers cannot review their own content' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (OLD.state, NEW.state) = ('needs-technical-review','needs-content-review') THEN
      IF NOT EXISTS (SELECT 1 FROM content_reviews r WHERE r.item_id = OLD.id AND r.version = OLD.current_version
                     AND r.review_type = 'technical' AND r.decision = 'approve') THEN
        RAISE EXCEPTION 'a technical approval for this version is required' USING ERRCODE = 'check_violation';
      END IF;
    ELSIF (OLD.state, NEW.state) = ('needs-content-review','approved') THEN
      SELECT has_audio INTO need_audio FROM content_versions v WHERE v.item_id = OLD.id AND v.version = OLD.current_version;
      IF NOT EXISTS (SELECT 1 FROM content_reviews r WHERE r.item_id = OLD.id AND r.version = OLD.current_version
                     AND r.review_type = 'content' AND r.decision = 'approve')
         OR NOT EXISTS (SELECT 1 FROM content_reviews r WHERE r.item_id = OLD.id AND r.version = OLD.current_version
                     AND r.review_type = 'rights' AND r.decision = 'approve')
         OR (coalesce(need_audio, false) AND NOT EXISTS (SELECT 1 FROM content_reviews r WHERE r.item_id = OLD.id
                     AND r.version = OLD.current_version AND r.review_type = 'audio-quality' AND r.decision = 'approve')) THEN
        RAISE EXCEPTION 'content, rights (and audio-quality for audio) approvals for this version are required' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  ELSIF (OLD.state, NEW.state) = ('approved','published') THEN
    IF NOT zema_has_role('content-editor') THEN
      RAISE EXCEPTION 'only content editors or administrators publish' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.published_version IS DISTINCT FROM OLD.current_version THEN
      RAISE EXCEPTION 'the approved version is the one that is published' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF (OLD.state, NEW.state) = ('approved','draft') THEN
    IF NOT (me = OLD.owner_id OR zema_has_role('content-editor')) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF (OLD.state, NEW.state) IN (('published','archived'), ('archived','draft')) THEN
    IF NOT zema_has_role('content-editor') THEN
      RAISE EXCEPTION 'only content editors archive or restore content' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF (OLD.state, NEW.state) = ('rejected','draft') THEN
    IF NOT (me = OLD.owner_id OR zema_has_role('content-editor')) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSE
    RAISE EXCEPTION 'illegal content transition % -> %', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
"""

OWNER_TABLES = {
    "lyrics_documents": "owner_id",
    "collections": "owner_id",
    "learner_state": "user_id",
    "ai_provider_configs": "user_id",
}
VISIBLE = "(state = 'published' AND (publish_at IS NULL OR publish_at <= now()))"


def _security_up() -> None:
    op.execute(HELPERS)
    for table, column in OWNER_TABLES.items():
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY {table}_owner ON {table} USING (zema_is_system() OR {column} = zema_current_user_id()) "
            f"WITH CHECK (zema_is_system() OR {column} = zema_current_user_id())"
        )
    for table in (
        "content_items",
        "content_versions",
        "content_reviews",
        "shares",
        "share_annotations",
        "assignments",
    ):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")

    # Content items.
    op.execute(
        "CREATE POLICY content_items_read ON content_items FOR SELECT USING (zema_is_system() OR owner_id = zema_current_user_id() "
        f"OR {VISIBLE} OR zema_has_role('content-editor') OR zema_has_role('reviewer'))"
    )
    op.execute(
        "CREATE POLICY content_items_insert ON content_items FOR INSERT WITH CHECK (zema_is_system() OR (owner_id = zema_current_user_id() "
        "AND state = 'draft' AND (zema_has_role('instructor') OR zema_has_role('content-editor'))))"
    )
    op.execute(
        "CREATE POLICY content_items_update ON content_items FOR UPDATE USING (zema_is_system() OR owner_id = zema_current_user_id() "
        "OR zema_has_role('content-editor') OR zema_has_role('reviewer')) "
        "WITH CHECK (zema_is_system() OR owner_id = zema_current_user_id() OR zema_has_role('content-editor') OR zema_has_role('reviewer'))"
    )
    op.execute(
        "CREATE TRIGGER content_items_guard BEFORE UPDATE ON content_items FOR EACH ROW EXECUTE FUNCTION zema_content_guard()"
    )

    # Versions: immutable; visible with their item (published versions are public, drafts only to the team).
    op.execute(
        "CREATE POLICY content_versions_read ON content_versions FOR SELECT USING (zema_is_system() OR created_by = zema_current_user_id() "
        "OR zema_has_role('content-editor') OR zema_has_role('reviewer') "
        "OR EXISTS (SELECT 1 FROM content_items i WHERE i.id = content_versions.item_id AND i.owner_id = zema_current_user_id()) "
        "OR EXISTS (SELECT 1 FROM content_items i WHERE i.id = content_versions.item_id AND i.state = 'published' "
        "AND i.published_version = content_versions.version AND (i.publish_at IS NULL OR i.publish_at <= now())))"
    )
    op.execute(
        "CREATE POLICY content_versions_insert ON content_versions FOR INSERT WITH CHECK (zema_is_system() OR (created_by = zema_current_user_id() "
        "AND (zema_has_role('content-editor') OR EXISTS (SELECT 1 FROM content_items i WHERE i.id = content_versions.item_id "
        "AND i.owner_id = zema_current_user_id() AND i.state = 'draft'))))"
    )
    op.execute(
        "CREATE TRIGGER content_versions_append_only BEFORE UPDATE OR DELETE ON content_versions FOR EACH ROW EXECUTE FUNCTION zema_append_only()"
    )

    # Reviews: append-only; reviewers only, never on their own content.
    op.execute(
        "CREATE POLICY content_reviews_read ON content_reviews FOR SELECT USING (zema_is_system() OR reviewer_id = zema_current_user_id() "
        "OR zema_has_role('content-editor') OR zema_has_role('reviewer') "
        "OR EXISTS (SELECT 1 FROM content_items i WHERE i.id = content_reviews.item_id AND i.owner_id = zema_current_user_id()))"
    )
    op.execute(
        "CREATE POLICY content_reviews_insert ON content_reviews FOR INSERT WITH CHECK (zema_is_system() OR (reviewer_id = zema_current_user_id() "
        "AND zema_has_role('reviewer') AND NOT EXISTS (SELECT 1 FROM content_items i WHERE i.id = content_reviews.item_id "
        "AND i.owner_id = zema_current_user_id())))"
    )
    op.execute(
        "CREATE TRIGGER content_reviews_append_only BEFORE UPDATE OR DELETE ON content_reviews FOR EACH ROW EXECUTE FUNCTION zema_append_only()"
    )

    # Sharing: a learner always sees their shares; an instructor only ACTIVE shares addressed to them.
    op.execute(
        "CREATE POLICY shares_read ON shares FOR SELECT USING (zema_is_system() OR learner_id = zema_current_user_id() "
        "OR (instructor_id = zema_current_user_id() AND status = 'active'))"
    )
    op.execute(
        "CREATE POLICY shares_insert ON shares FOR INSERT WITH CHECK (zema_is_system() OR (learner_id = zema_current_user_id() AND status = 'active'))"
    )
    op.execute(
        "CREATE POLICY shares_update ON shares FOR UPDATE USING (zema_is_system() OR learner_id = zema_current_user_id()) "
        "WITH CHECK (zema_is_system() OR learner_id = zema_current_user_id())"
    )
    op.execute(
        "CREATE POLICY share_annotations_read ON share_annotations FOR SELECT USING (zema_is_system() OR "
        "EXISTS (SELECT 1 FROM shares s WHERE s.id = share_annotations.share_id))"
    )
    op.execute(
        "CREATE POLICY share_annotations_insert ON share_annotations FOR INSERT WITH CHECK (zema_is_system() OR (author_id = zema_current_user_id() "
        "AND EXISTS (SELECT 1 FROM shares s WHERE s.id = share_annotations.share_id AND s.status = 'active' "
        "AND (s.instructor_id = zema_current_user_id() OR s.learner_id = zema_current_user_id()))))"
    )
    op.execute(
        "CREATE TRIGGER share_annotations_append_only BEFORE UPDATE OR DELETE ON share_annotations FOR EACH ROW EXECUTE FUNCTION zema_append_only()"
    )
    op.execute(
        "CREATE POLICY assignments_read ON assignments FOR SELECT USING (zema_is_system() OR learner_id = zema_current_user_id() "
        "OR instructor_id = zema_current_user_id())"
    )
    op.execute(
        "CREATE POLICY assignments_insert ON assignments FOR INSERT WITH CHECK (zema_is_system() OR (instructor_id = zema_current_user_id() "
        "AND zema_has_role('instructor')))"
    )
    op.execute(
        "CREATE POLICY assignments_update ON assignments FOR UPDATE USING (zema_is_system() OR learner_id = zema_current_user_id() "
        "OR instructor_id = zema_current_user_id()) WITH CHECK (zema_is_system() OR learner_id = zema_current_user_id() "
        "OR instructor_id = zema_current_user_id())"
    )

    # Instructors read exactly the records a learner explicitly shared (additional permissive SELECT policies).
    shared = (
        "EXISTS (SELECT 1 FROM shares s WHERE s.status = 'active' AND s.instructor_id = zema_current_user_id() "
        "AND s.target_type = 'practice_session' AND s.target_id = {col})"
    )
    for table, col in (
        ("practice_sessions", "practice_sessions.id"),
        ("performance_metrics", "performance_metrics.session_id"),
        ("mistake_events", "mistake_events.session_id"),
    ):
        op.execute(f"CREATE POLICY {table}_shared ON {table} FOR SELECT USING ({shared.format(col=col)})")
    op.execute(
        "CREATE POLICY library_items_shared ON library_items FOR SELECT USING (EXISTS (SELECT 1 FROM shares s WHERE s.status = 'active' "
        "AND s.instructor_id = zema_current_user_id() AND s.target_type = 'library_item' AND s.target_id = library_items.id))"
    )


def _security_down() -> None:
    for table in ("practice_sessions", "performance_metrics", "mistake_events", "library_items"):
        op.execute(f"DROP POLICY IF EXISTS {table}_shared ON {table}")
    op.execute("DROP TRIGGER IF EXISTS content_items_guard ON content_items")
    op.execute("DROP FUNCTION IF EXISTS zema_content_guard()")
    op.execute("DROP FUNCTION IF EXISTS zema_append_only() CASCADE")
    op.execute("DROP FUNCTION IF EXISTS zema_has_role(text) CASCADE")


def upgrade() -> None:
    # ### commands auto generated by Alembic - please adjust! ###
    op.create_table(
        "ai_provider_configs",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column("base_url", sa.String(length=500), nullable=False),
        sa.Column("model", sa.String(length=200), nullable=True),
        sa.Column("encrypted_key", sa.LargeBinary(), nullable=True),
        sa.Column("key_hint", sa.String(length=8), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "kind IN ('local', 'openai-compatible', 'custom')", name=op.f("ck_ai_provider_configs_kind")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_ai_provider_configs_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_ai_provider_configs")),
    )
    op.create_table(
        "assignments",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("instructor_id", sa.Uuid(), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("lesson_key", sa.String(length=160), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=12), server_default="assigned", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('assigned', 'done', 'dismissed')", name=op.f("ck_assignments_status")),
        sa.CheckConstraint("learner_id <> instructor_id", name=op.f("ck_assignments_not_self")),
        sa.ForeignKeyConstraint(
            ["instructor_id"],
            ["users.id"],
            name=op.f("fk_assignments_instructor_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["learner_id"], ["users.id"], name=op.f("fk_assignments_learner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assignments")),
    )
    op.create_index(op.f("ix_assignments_instructor_id"), "assignments", ["instructor_id"], unique=False)
    op.create_index(op.f("ix_assignments_learner_id"), "assignments", ["learner_id"], unique=False)
    op.create_table(
        "collections",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("kind", sa.String(length=16), server_default="collection", nullable=False),
        sa.Column(
            "items",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("kind IN ('collection', 'playlist')", name=op.f("ck_collections_kind")),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_collections_owner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_collections")),
    )
    op.create_index(op.f("ix_collections_owner_id"), "collections", ["owner_id"], unique=False)
    op.create_table(
        "content_items",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("state", sa.String(length=24), server_default="draft", nullable=False),
        sa.Column("current_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("published_version", sa.Integer(), nullable=True),
        sa.Column("publish_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "kind IN ('course', 'exercise', 'rhythm-pattern', 'tuning-profile', 'lyrics', 'mezmur', 'lesson-package', 'demonstration')",
            name=op.f("ck_content_items_kind"),
        ),
        sa.CheckConstraint(
            "state IN ('draft', 'processing', 'needs-technical-review', 'needs-content-review', 'approved', 'published', 'archived', 'rejected')",
            name=op.f("ck_content_items_state"),
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_content_items_owner_id_users"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_items")),
        sa.UniqueConstraint("slug", name=op.f("uq_content_items_slug")),
    )
    op.create_index(op.f("ix_content_items_owner_id"), "content_items", ["owner_id"], unique=False)
    op.create_index("ix_content_items_state", "content_items", ["state"], unique=False)
    op.create_table(
        "learner_state",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "data",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_learner_state_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_learner_state")),
    )
    op.create_table(
        "shares",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("instructor_id", sa.Uuid(), nullable=False),
        sa.Column("target_type", sa.String(length=24), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=12), server_default="active", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('active', 'revoked')", name=op.f("ck_shares_status")),
        sa.CheckConstraint(
            "target_type IN ('practice_session', 'library_item')", name=op.f("ck_shares_target_type")
        ),
        sa.CheckConstraint("learner_id <> instructor_id", name=op.f("ck_shares_not_self")),
        sa.ForeignKeyConstraint(
            ["instructor_id"], ["users.id"], name=op.f("fk_shares_instructor_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["learner_id"], ["users.id"], name=op.f("fk_shares_learner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shares")),
    )
    op.create_index(op.f("ix_shares_instructor_id"), "shares", ["instructor_id"], unique=False)
    op.create_index(op.f("ix_shares_learner_id"), "shares", ["learner_id"], unique=False)
    op.create_index(
        "uq_shares_active",
        "shares",
        ["learner_id", "instructor_id", "target_type", "target_id"],
        unique=True,
        postgresql_where=sa.text("status = 'active'"),
    )
    op.create_table(
        "content_reviews",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("review_type", sa.String(length=16), nullable=False),
        sa.Column("reviewer_id", sa.Uuid(), nullable=False),
        sa.Column("decision", sa.String(length=16), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "decision IN ('approve', 'reject', 'request-changes')", name=op.f("ck_content_reviews_decision")
        ),
        sa.CheckConstraint(
            "review_type IN ('technical', 'content', 'rights', 'audio-quality')",
            name=op.f("ck_content_reviews_review_type"),
        ),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["content_items.id"],
            name=op.f("fk_content_reviews_item_id_content_items"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_id"],
            ["users.id"],
            name=op.f("fk_content_reviews_reviewer_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_reviews")),
    )
    op.create_index(
        "ix_content_reviews_item_version", "content_reviews", ["item_id", "version"], unique=False
    )
    op.create_table(
        "content_versions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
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
        sa.Column(
            "rights",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "sources",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("has_audio", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_content_versions_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["content_items.id"],
            name=op.f("fk_content_versions_item_id_content_items"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_versions")),
        sa.UniqueConstraint("item_id", "version", name=op.f("uq_content_versions_item_id_version")),
    )
    op.create_index(op.f("ix_content_versions_item_id"), "content_versions", ["item_id"], unique=False)
    op.create_table(
        "share_annotations",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("share_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("at_s", sa.Float(), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("lang", sa.String(length=8), server_default="en", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["author_id"], ["users.id"], name=op.f("fk_share_annotations_author_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["share_id"], ["shares.id"], name=op.f("fk_share_annotations_share_id_shares"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_share_annotations")),
    )
    op.create_index(op.f("ix_share_annotations_share_id"), "share_annotations", ["share_id"], unique=False)
    op.create_table(
        "lyrics_documents",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("library_item_id", sa.Uuid(), nullable=True),
        sa.Column("language", sa.String(length=16), nullable=False),
        sa.Column(
            "doc",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["library_item_id"],
            ["library_items.id"],
            name=op.f("fk_lyrics_documents_library_item_id_library_items"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_lyrics_documents_owner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lyrics_documents")),
    )
    op.create_index(
        op.f("ix_lyrics_documents_library_item_id"), "lyrics_documents", ["library_item_id"], unique=False
    )
    op.create_index(op.f("ix_lyrics_documents_owner_id"), "lyrics_documents", ["owner_id"], unique=False)
    op.alter_column(
        "courses",
        "publication_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    op.alter_column(
        "learning_pathways",
        "publication_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    op.alter_column(
        "lessons",
        "publication_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    op.alter_column(
        "mezmurs",
        "publication_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    op.alter_column(
        "publication_events",
        "from_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=True,
    )
    op.alter_column(
        "publication_events",
        "to_status",
        existing_type=sa.VARCHAR(length=16),
        type_=sa.String(length=24),
        existing_nullable=False,
    )
    # ### end Alembic commands ###
    _swap_checks(NEW_STATES, NEW_ROLES, ENTITY_NEW, "up")
    _security_up()


def downgrade() -> None:
    _security_down()
    _swap_checks(OLD_STATES, OLD_ROLES, ENTITY_OLD, "down")
    # ### commands auto generated by Alembic - please adjust! ###
    op.alter_column(
        "publication_events",
        "to_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=False,
    )
    op.alter_column(
        "publication_events",
        "from_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=True,
    )
    op.alter_column(
        "mezmurs",
        "publication_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=False,
    )
    op.alter_column(
        "lessons",
        "publication_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=False,
    )
    op.alter_column(
        "learning_pathways",
        "publication_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=False,
    )
    op.alter_column(
        "courses",
        "publication_status",
        existing_type=sa.String(length=24),
        type_=sa.VARCHAR(length=16),
        existing_nullable=False,
    )
    op.drop_index(op.f("ix_lyrics_documents_owner_id"), table_name="lyrics_documents")
    op.drop_index(op.f("ix_lyrics_documents_library_item_id"), table_name="lyrics_documents")
    op.drop_table("lyrics_documents")
    op.drop_index(op.f("ix_share_annotations_share_id"), table_name="share_annotations")
    op.drop_table("share_annotations")
    op.drop_index(op.f("ix_content_versions_item_id"), table_name="content_versions")
    op.drop_table("content_versions")
    op.drop_index("ix_content_reviews_item_version", table_name="content_reviews")
    op.drop_table("content_reviews")
    op.drop_index("uq_shares_active", table_name="shares", postgresql_where=sa.text("status = 'active'"))
    op.drop_index(op.f("ix_shares_learner_id"), table_name="shares")
    op.drop_index(op.f("ix_shares_instructor_id"), table_name="shares")
    op.drop_table("shares")
    op.drop_table("learner_state")
    op.drop_index("ix_content_items_state", table_name="content_items")
    op.drop_index(op.f("ix_content_items_owner_id"), table_name="content_items")
    op.drop_table("content_items")
    op.drop_index(op.f("ix_collections_owner_id"), table_name="collections")
    op.drop_table("collections")
    op.drop_index(op.f("ix_assignments_learner_id"), table_name="assignments")
    op.drop_index(op.f("ix_assignments_instructor_id"), table_name="assignments")
    op.drop_table("assignments")
    op.drop_table("ai_provider_configs")
    # ### end Alembic commands ###
