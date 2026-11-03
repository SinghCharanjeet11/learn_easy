"""Session revocation, shared rate limits, durable job columns, concept domains, misconceptions."""
from alembic import op
import sqlalchemy as sa

revision = "0005_integrity_security"
down_revision = "0004_ai_learning"
branch_labels = None
depends_on = None

MISCONCEPTIONS = [
    ("ll-insertion", "Insertion always changes the head.", "Predict which two links change when inserting after the head."),
    ("ll-deletion", "Deleting a node only removes its memory.", "Trace the predecessor link after deleting a middle node."),
    ("ll-reversal", "Reversal changes values but keeps all links.", "Follow the next pointer before and after each link reversal."),
    ("ll-traversal-complexity", "Linked list access by index is constant time.", "Count how many next links must be followed to reach an index."),
]
JOB_TABLES = ("transcription_jobs", "refinement_jobs")


def _now():
    return sa.func.now()


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()))
    for table in ("folders", "tags", "learning_resources", "interview_sessions"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()))

    op.create_table(
        "revoked_tokens",
        sa.Column("jti", sa.String(64), primary_key=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
    )
    op.create_index("ix_revoked_tokens_expires_at", "revoked_tokens", ["expires_at"])
    op.create_table(
        "rate_limit_buckets",
        sa.Column("key", sa.String(200), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
    )
    op.create_index("ix_rate_limit_buckets_expires_at", "rate_limit_buckets", ["expires_at"])

    for table in JOB_TABLES:
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))
            batch.add_column(sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"))
            batch.add_column(sa.Column("available_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()))
            batch.add_column(sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True))
        op.create_index(f"ix_{table}_status_available", table, ["status", "available_at"])
    with op.batch_alter_table("refinement_jobs") as batch:
        batch.add_column(sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True))

    with op.batch_alter_table("concepts") as batch:
        batch.add_column(sa.Column("domain", sa.String(32), nullable=False, server_default="general"))
    op.create_index("ix_concepts_domain", "concepts", ["domain"])
    op.execute("UPDATE concepts SET domain = 'dsa' WHERE id LIKE 'll-%'")
    op.execute("UPDATE concepts SET domain = 'neuro' WHERE id LIKE 'brain-%'")

    op.create_table(
        "misconceptions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("concept_id", sa.String(80), sa.ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("misconception", sa.Text(), nullable=False),
        sa.Column("follow_up", sa.Text(), nullable=False),
    )
    op.create_index("ix_misconceptions_concept_id", "misconceptions", ["concept_id"])
    table = sa.table("misconceptions", sa.column("concept_id", sa.String), sa.column("misconception", sa.Text), sa.column("follow_up", sa.Text))
    op.bulk_insert(table, [{"concept_id": c, "misconception": m, "follow_up": f} for c, m, f in MISCONCEPTIONS])

    with op.batch_alter_table("interview_sessions") as batch:
        batch.add_column(sa.Column("domains", sa.JSON(), nullable=False, server_default="[]"))
    op.create_index("ix_learning_evidence_owner_concept_created", "learning_evidence", ["owner_id", "concept_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_learning_evidence_owner_concept_created", table_name="learning_evidence")
    with op.batch_alter_table("interview_sessions") as batch:
        batch.drop_column("domains")
    op.drop_index("ix_misconceptions_concept_id", table_name="misconceptions")
    op.drop_table("misconceptions")
    op.drop_index("ix_concepts_domain", table_name="concepts")
    with op.batch_alter_table("concepts") as batch:
        batch.drop_column("domain")
    with op.batch_alter_table("refinement_jobs") as batch:
        batch.drop_column("accepted_at")
    for table in JOB_TABLES:
        op.drop_index(f"ix_{table}_status_available", table_name=table)
        with op.batch_alter_table(table) as batch:
            for column in ("lease_expires_at", "available_at", "max_attempts", "attempts"):
                batch.drop_column(column)
    op.drop_index("ix_rate_limit_buckets_expires_at", table_name="rate_limit_buckets")
    op.drop_table("rate_limit_buckets")
    op.drop_index("ix_revoked_tokens_expires_at", table_name="revoked_tokens")
    op.drop_table("revoked_tokens")
    for table in ("interview_sessions", "learning_resources", "tags", "folders"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("updated_at")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("updated_at")
        batch.drop_column("token_version")
