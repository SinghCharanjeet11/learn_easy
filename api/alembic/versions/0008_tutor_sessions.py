"""Persisted tutor sessions and grounded messages."""
from alembic import op
import sqlalchemy as sa

revision = "0008_tutor_sessions"
down_revision = "0007_code_lab_runs"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tutor_sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("context", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_tutor_sessions_owner_id", "tutor_sessions", ["owner_id"])
    op.create_index("ix_tutor_sessions_owner_updated", "tutor_sessions", ["owner_id", "updated_at"])
    op.create_table(
        "tutor_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("session_id", sa.Integer(), sa.ForeignKey("tutor_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(8), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("claims", sa.JSON(), nullable=False),
        sa.Column("insufficient_evidence", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("mode", sa.String(8), nullable=False, server_default="demo"),
        sa.Column("allowed_max_seconds", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("role IN ('learner', 'tutor')", name="ck_tutor_messages_role"),
    )
    op.create_index("ix_tutor_messages_session_id", "tutor_messages", ["session_id"])
    op.create_index("ix_tutor_messages_owner_id", "tutor_messages", ["owner_id"])
    op.create_index("ix_tutor_messages_session_created", "tutor_messages", ["session_id", "created_at"])


def downgrade() -> None:
    for index in ("ix_tutor_messages_session_created", "ix_tutor_messages_owner_id", "ix_tutor_messages_session_id"):
        op.drop_index(index, table_name="tutor_messages")
    op.drop_table("tutor_messages")
    op.drop_index("ix_tutor_sessions_owner_updated", table_name="tutor_sessions")
    op.drop_index("ix_tutor_sessions_owner_id", table_name="tutor_sessions")
    op.drop_table("tutor_sessions")
