"""Vector embeddings (pgvector on PostgreSQL), resource indexing status and index jobs.

Existing demo embeddings (128-d JSON) are re-computed at the configured dimension so query and
chunk vectors always share one model and size.
"""
from alembic import op
import sqlalchemy as sa

from app.core.config import get_settings
from app.services.rag.adapters import DEMO_EMBEDDING_MODEL, DemoHashEmbedder

revision = "0006_pgvector"
down_revision = "0005_integrity_security"
branch_labels = None
depends_on = None


def _vector_literal(values: list[float]) -> str:
    return "[" + ",".join(repr(float(value)) for value in values) + "]"


def upgrade() -> None:
    bind = op.get_bind()
    dimensions = get_settings().embedding_dimensions
    postgres = bind.dialect.name == "postgresql"

    with op.batch_alter_table("learning_resources") as batch:
        batch.add_column(sa.Column("status", sa.String(16), nullable=False, server_default="ready"))
        batch.create_check_constraint("ck_learning_resources_status", "status IN ('indexing', 'ready', 'failed')")

    rows = bind.execute(sa.text("SELECT id, content FROM resource_chunks")).fetchall()
    embedder = DemoHashEmbedder(dimensions)
    if postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
        op.execute("ALTER TABLE resource_chunks DROP COLUMN embedding")
        op.execute(f"ALTER TABLE resource_chunks ADD COLUMN embedding vector({dimensions})")
        op.add_column("resource_chunks", sa.Column("embedding_model", sa.String(120), nullable=True))
        for chunk_id, content in rows:
            bind.execute(
                sa.text("UPDATE resource_chunks SET embedding = CAST(:vector AS vector), embedding_model = :model WHERE id = :id"),
                {"vector": _vector_literal(embedder.embed(content)), "model": DEMO_EMBEDDING_MODEL, "id": chunk_id},
            )
        op.execute("CREATE INDEX ix_resource_chunks_embedding ON resource_chunks USING hnsw (embedding vector_cosine_ops)")
    else:
        with op.batch_alter_table("resource_chunks") as batch:
            batch.alter_column("embedding", existing_type=sa.JSON(), nullable=True)
            batch.add_column(sa.Column("embedding_model", sa.String(120), nullable=True))
        chunks = sa.table("resource_chunks", sa.column("id", sa.Integer), sa.column("embedding", sa.JSON), sa.column("embedding_model", sa.String))
        for chunk_id, content in rows:
            bind.execute(chunks.update().where(chunks.c.id == chunk_id).values(embedding=embedder.embed(content), embedding_model=DEMO_EMBEDDING_MODEL))

    op.create_table(
        "resource_index_jobs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resource_id", sa.Integer(), sa.ForeignKey("learning_resources.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("embedding_model", sa.String(120), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("error", sa.String(500), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_resource_index_jobs_resource_id", "resource_index_jobs", ["resource_id"])
    op.create_index("ix_resource_index_jobs_owner_id", "resource_index_jobs", ["owner_id"])
    op.create_index("ix_resource_index_jobs_status_available", "resource_index_jobs", ["status", "available_at"])


def downgrade() -> None:
    bind = op.get_bind()
    op.drop_index("ix_resource_index_jobs_status_available", table_name="resource_index_jobs")
    op.drop_index("ix_resource_index_jobs_owner_id", table_name="resource_index_jobs")
    op.drop_index("ix_resource_index_jobs_resource_id", table_name="resource_index_jobs")
    op.drop_table("resource_index_jobs")
    rows = bind.execute(sa.text("SELECT id, content FROM resource_chunks")).fetchall()
    legacy = DemoHashEmbedder(128)
    chunks = sa.table("resource_chunks", sa.column("id", sa.Integer), sa.column("embedding", sa.JSON))
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_resource_chunks_embedding")
        op.execute("ALTER TABLE resource_chunks DROP COLUMN embedding")
        op.add_column("resource_chunks", sa.Column("embedding", sa.JSON(), nullable=True))
        op.drop_column("resource_chunks", "embedding_model")
    else:
        with op.batch_alter_table("resource_chunks") as batch:
            batch.drop_column("embedding_model")
    for chunk_id, content in rows:
        bind.execute(chunks.update().where(chunks.c.id == chunk_id).values(embedding=legacy.embed(content)))
    with op.batch_alter_table("resource_chunks") as batch:
        batch.alter_column("embedding", existing_type=sa.JSON(), nullable=False)
    with op.batch_alter_table("learning_resources") as batch:
        batch.drop_constraint("ck_learning_resources_status", type_="check")
        batch.drop_column("status")
