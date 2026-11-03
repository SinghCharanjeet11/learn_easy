"""Persisted Code Lab runs, server-judged predictions, and stack/queue concepts."""
from alembic import op
import sqlalchemy as sa

revision = "0007_code_lab_runs"
down_revision = "0006_pgvector"
branch_labels = None
depends_on = None

CONCEPTS = [
    ("stack-lifo", "Stack: last in, first out", "A stack removes the most recently pushed item first.", [], ["last", "first", "top"], "stack"),
    ("stack-operations", "Stack operations", "Push adds to the top, pop removes from the top, and peek reads it without removing it.", ["stack-lifo"], ["push", "pop", "peek"], "stack"),
    ("queue-fifo", "Queue: first in, first out", "A queue removes the oldest item first.", [], ["first", "oldest", "front"], "queue"),
    ("queue-operations", "Queue operations", "Enqueue adds at the rear, dequeue removes from the front, and peek reads the front.", ["queue-fifo"], ["enqueue", "dequeue", "rear"], "queue"),
]
MISCONCEPTIONS = [
    ("stack-lifo", "A stack returns items in the order they were added.", "Push 1, 2, 3 and predict the order pop returns them."),
    ("queue-fifo", "Dequeue removes the newest item.", "Enqueue 1, 2, 3 and predict which item dequeue returns first."),
]


def upgrade() -> None:
    op.create_table(
        "code_lab_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("module_id", sa.String(40), nullable=False),
        sa.Column("program", sa.JSON(), nullable=False),
        sa.Column("events", sa.JSON(), nullable=False),
        sa.Column("final_state", sa.JSON(), nullable=False),
        sa.Column("events_sha256", sa.String(64), nullable=False),
        sa.Column("has_error", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_code_lab_runs_owner_id", "code_lab_runs", ["owner_id"])
    op.create_index("ix_code_lab_runs_owner_created", "code_lab_runs", ["owner_id", "created_at"])
    op.create_table(
        "code_lab_predictions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("run_id", sa.Integer(), sa.ForeignKey("code_lab_runs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("predicted_type", sa.String(40), nullable=False),
        sa.Column("correct", sa.Boolean(), nullable=False),
        sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("assessment_attempts.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("run_id", "seq", name="uq_code_lab_predictions_run_seq"),
    )
    op.create_index("ix_code_lab_predictions_run_id", "code_lab_predictions", ["run_id"])
    op.create_index("ix_code_lab_predictions_owner_id", "code_lab_predictions", ["owner_id"])

    concepts = sa.table("concepts", sa.column("id", sa.String), sa.column("title", sa.String), sa.column("description", sa.Text), sa.column("prerequisites", sa.JSON), sa.column("rubric", sa.JSON), sa.column("revisit", sa.JSON), sa.column("domain", sa.String))
    assessments = sa.table("assessments", sa.column("concept_id", sa.String), sa.column("kind", sa.String), sa.column("prompt", sa.Text), sa.column("expected_keywords", sa.JSON), sa.column("rubric", sa.JSON))
    misconceptions = sa.table("misconceptions", sa.column("concept_id", sa.String), sa.column("misconception", sa.Text), sa.column("follow_up", sa.Text))
    for concept_id, title, description, prerequisites, keywords, module in CONCEPTS:
        rubric = {"keywords": keywords, "pass_score": 0.7, "evidence_rule": "at least two distinct assessment kinds, each score >= 0.7"}
        op.bulk_insert(concepts, [{"id": concept_id, "title": title, "description": description, "prerequisites": prerequisites, "rubric": rubric, "revisit": {"type": "code", "path": f"/code-lab?module={module}"}, "domain": "dsa"}])
        op.bulk_insert(assessments, [{"concept_id": concept_id, "kind": "quiz", "prompt": f"Explain {title.lower()} in your own words.", "expected_keywords": keywords, "rubric": rubric}])
    op.bulk_insert(misconceptions, [{"concept_id": c, "misconception": m, "follow_up": f} for c, m, f in MISCONCEPTIONS])


def downgrade() -> None:
    ids = ", ".join(f"'{concept[0]}'" for concept in CONCEPTS)
    op.execute(f"DELETE FROM misconceptions WHERE concept_id IN ({ids})")
    op.execute(f"DELETE FROM assessments WHERE concept_id IN ({ids})")
    op.execute(f"DELETE FROM concepts WHERE id IN ({ids})")
    op.drop_index("ix_code_lab_predictions_owner_id", table_name="code_lab_predictions")
    op.drop_index("ix_code_lab_predictions_run_id", table_name="code_lab_predictions")
    op.drop_table("code_lab_predictions")
    op.drop_index("ix_code_lab_runs_owner_created", table_name="code_lab_runs")
    op.drop_index("ix_code_lab_runs_owner_id", table_name="code_lab_runs")
    op.drop_table("code_lab_runs")
