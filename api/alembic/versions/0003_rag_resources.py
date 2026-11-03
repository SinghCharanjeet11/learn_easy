"""Add owner-scoped learning resources and source-aware chunks."""
from alembic import op
import sqlalchemy as sa

revision = "0003_rag_resources"
down_revision = "0002_quick_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "learning_resources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=240), nullable=False),
        sa.Column("filename", sa.String(length=180), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("source_type", sa.String(length=16), nullable=False),
        sa.Column("access_scope", sa.String(length=16), nullable=False, server_default="private"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("chunk_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("source_type IN ('note', 'transcript', 'pdf', 'slides', 'code')", name="ck_learning_resources_source_type"),
        sa.CheckConstraint("access_scope IN ('private', 'shared')", name="ck_learning_resources_access_scope"),
    )
    op.create_index("ix_learning_resources_owner_id", "learning_resources", ["owner_id"])
    op.create_table(
        "resource_chunks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resource_id", sa.Integer(), sa.ForeignKey("learning_resources.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("source_type", sa.String(length=16), nullable=False),
        sa.Column("page", sa.Integer(), nullable=True),
        sa.Column("slide", sa.Integer(), nullable=True),
        sa.Column("start_ts", sa.Float(), nullable=True),
        sa.Column("end_ts", sa.Float(), nullable=True),
        sa.Column("code_path", sa.String(length=500), nullable=True),
        sa.Column("line_start", sa.Integer(), nullable=True),
        sa.Column("line_end", sa.Integer(), nullable=True),
        sa.Column("embedding", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("end_ts IS NULL OR start_ts IS NULL OR end_ts >= start_ts", name="ck_resource_chunks_time_range"),
        sa.CheckConstraint("page IS NULL OR page >= 1", name="ck_resource_chunks_page_positive"),
        sa.CheckConstraint("slide IS NULL OR slide >= 1", name="ck_resource_chunks_slide_positive"),
        sa.CheckConstraint("line_start IS NULL OR line_start >= 1", name="ck_resource_chunks_line_start_positive"),
        sa.CheckConstraint("line_end IS NULL OR line_start IS NULL OR line_end >= line_start", name="ck_resource_chunks_line_range"),
        sa.UniqueConstraint("resource_id", "ordinal", name="uq_resource_chunks_resource_ordinal"),
    )
    op.create_index("ix_resource_chunks_resource_id", "resource_chunks", ["resource_id"])
    op.create_index("ix_resource_chunks_owner_id", "resource_chunks", ["owner_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute(
            "CREATE INDEX ix_resource_chunks_search ON resource_chunks USING gin "
            "(to_tsvector('simple', content))"
        )


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_resource_chunks_search")
    op.drop_index("ix_resource_chunks_owner_id", table_name="resource_chunks")
    op.drop_index("ix_resource_chunks_resource_id", table_name="resource_chunks")
    op.drop_table("resource_chunks")
    op.drop_index("ix_learning_resources_owner_id", table_name="learning_resources")
    op.drop_table("learning_resources")
