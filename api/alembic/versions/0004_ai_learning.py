"""Add note AI jobs, adaptive evidence, and interview sessions."""
from alembic import op
import sqlalchemy as sa

revision = "0004_ai_learning"
down_revision = "0003_rag_resources"
branch_labels = None
depends_on = None

CONCEPTS = [
    ("ll-node-pointer", "Nodes and pointers", "A node stores a value and a link to the next node.", [], ["node", "pointer", "next"] , {"type": "code", "path": "/code-lab"}),
    ("ll-insertion", "Linked list insertion", "Insert a node by reconnecting predecessor and successor links.", ["ll-node-pointer"], ["insert", "link", "next"], {"type": "code", "path": "/code-lab"}),
    ("ll-deletion", "Linked list deletion", "Delete a node by reconnecting its predecessor around it.", ["ll-node-pointer"], ["delete", "predecessor", "link"], {"type": "code", "path": "/code-lab"}),
    ("ll-reversal", "Linked list reversal", "Reverse links and then update head and tail.", ["ll-node-pointer"], ["reverse", "pointer", "head"], {"type": "code", "path": "/code-lab"}),
    ("ll-traversal-complexity", "Traversal complexity", "A linked list traversal visits nodes sequentially in O(n) time.", ["ll-node-pointer"], ["traverse", "each node", "O(n)"], {"type": "code", "path": "/code-lab"}),
    ("brain-frontal", "Frontal lobe", "Simplified educational overview of planning and voluntary movement.", [], ["frontal", "planning", "voluntary movement"], {"type": "region", "path": "/learn/brain", "region_id": "frontal"}),
    ("brain-parietal", "Parietal lobe", "Simplified educational overview of integrating sensory information.", [], ["parietal", "sensory", "touch"], {"type": "region", "path": "/learn/brain", "region_id": "parietal"}),
    ("brain-temporal", "Temporal lobe", "Simplified educational overview of hearing and aspects of memory.", [], ["temporal", "hearing", "memory"], {"type": "region", "path": "/learn/brain", "region_id": "temporal"}),
    ("brain-occipital", "Occipital lobe", "Simplified educational overview of visual processing.", [], ["occipital", "visual", "vision"], {"type": "region", "path": "/learn/brain", "region_id": "occipital"}),
    ("brain-cerebellum", "Cerebellum", "Simplified educational overview of coordination and balance.", [], ["cerebellum", "coordination", "balance"], {"type": "region", "path": "/learn/brain", "region_id": "cerebellum"}),
    ("brain-brainstem", "Brainstem", "Simplified educational overview of essential automatic functions.", [], ["brainstem", "automatic", "breathing"], {"type": "region", "path": "/learn/brain", "region_id": "brainstem"}),
    ("brain-hippocampus", "Hippocampus", "Simplified educational overview of memory formation.", [], ["hippocampus", "memory", "formation"], {"type": "region", "path": "/learn/brain", "region_id": "hippocampus"}),
]


def upgrade() -> None:
    op.create_table(
        "transcription_jobs",
        sa.Column("id", sa.Integer(), primary_key=True), sa.Column("note_id", sa.Integer(), sa.ForeignKey("notes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("filename", sa.String(180), nullable=False),
        sa.Column("content_type", sa.String(120), nullable=False), sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("mode", sa.String(16), nullable=False, server_default="demo"), sa.Column("transcript", sa.Text()), sa.Column("error", sa.String(500)),
        sa.Column("audio_data", sa.LargeBinary()), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_transcription_jobs_note_id", "transcription_jobs", ["note_id"])
    op.create_index("ix_transcription_jobs_owner_id", "transcription_jobs", ["owner_id"])
    op.create_table(
        "refinement_jobs",
        sa.Column("id", sa.Integer(), primary_key=True), sa.Column("note_id", sa.Integer(), sa.ForeignKey("notes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("input_version", sa.Integer(), nullable=False),
        sa.Column("settings", sa.JSON(), nullable=False), sa.Column("status", sa.String(16), nullable=False, server_default="pending"), sa.Column("output", sa.Text()),
        sa.Column("error", sa.String(500)), sa.Column("mode", sa.String(16), nullable=False, server_default="demo"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()), sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_refinement_jobs_note_id", "refinement_jobs", ["note_id"])
    op.create_index("ix_refinement_jobs_owner_id", "refinement_jobs", ["owner_id"])
    op.create_table("note_ai_settings", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("auto_refine_after_pause", sa.Boolean(), nullable=False, server_default=sa.false()), sa.Column("pause_seconds", sa.Integer(), nullable=False, server_default="5"), sa.UniqueConstraint("owner_id", name="uq_note_ai_settings_owner"))
    op.create_index("ix_note_ai_settings_owner_id", "note_ai_settings", ["owner_id"])

    op.create_table("concepts", sa.Column("id", sa.String(80), primary_key=True), sa.Column("title", sa.String(180), nullable=False), sa.Column("description", sa.Text(), nullable=False), sa.Column("prerequisites", sa.JSON(), nullable=False), sa.Column("rubric", sa.JSON(), nullable=False), sa.Column("revisit", sa.JSON(), nullable=False))
    op.create_table("assessments", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("concept_id", sa.String(80), sa.ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False), sa.Column("kind", sa.String(24), nullable=False), sa.Column("prompt", sa.Text(), nullable=False), sa.Column("expected_keywords", sa.JSON(), nullable=False), sa.Column("rubric", sa.JSON(), nullable=False))
    op.create_index("ix_assessments_concept_id", "assessments", ["concept_id"])
    op.create_table("assessment_attempts", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("assessment_id", sa.Integer(), sa.ForeignKey("assessments.id", ondelete="SET NULL")), sa.Column("concept_id", sa.String(80), sa.ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False), sa.Column("kind", sa.String(24), nullable=False), sa.Column("response", sa.Text(), nullable=False), sa.Column("score", sa.Float(), nullable=False), sa.Column("feedback", sa.Text(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    for table in ("assessment_attempts",):
        op.create_index(f"ix_{table}_owner_id", table, ["owner_id"]); op.create_index(f"ix_{table}_assessment_id", table, ["assessment_id"]); op.create_index(f"ix_{table}_concept_id", table, ["concept_id"])
    op.create_table("learning_evidence", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("concept_id", sa.String(80), sa.ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False), sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("assessment_attempts.id", ondelete="SET NULL")), sa.Column("kind", sa.String(24), nullable=False), sa.Column("score", sa.Float(), nullable=False), sa.Column("state", sa.String(24), nullable=False), sa.Column("explanation", sa.Text(), nullable=False), sa.Column("revisit", sa.JSON(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    for column in ("owner_id", "concept_id", "attempt_id"):
        op.create_index(f"ix_learning_evidence_{column}", "learning_evidence", [column])
    op.create_table("interview_sessions", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("target_role", sa.String(160), nullable=False), sa.Column("status", sa.String(16), nullable=False, server_default="in_progress"), sa.Column("questions", sa.JSON(), nullable=False), sa.Column("answers", sa.JSON(), nullable=False), sa.Column("scorecard", sa.JSON(), nullable=False), sa.Column("mode", sa.String(16), nullable=False, server_default="demo"), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    op.create_index("ix_interview_sessions_owner_id", "interview_sessions", ["owner_id"])

    concepts = sa.table("concepts", sa.column("id", sa.String), sa.column("title", sa.String), sa.column("description", sa.Text), sa.column("prerequisites", sa.JSON), sa.column("rubric", sa.JSON), sa.column("revisit", sa.JSON))
    assessments = sa.table("assessments", sa.column("concept_id", sa.String), sa.column("kind", sa.String), sa.column("prompt", sa.Text), sa.column("expected_keywords", sa.JSON), sa.column("rubric", sa.JSON))
    for concept_id, title, description, prerequisites, keywords, revisit in CONCEPTS:
        rubric = {"keywords": keywords, "pass_score": 0.7, "evidence_rule": "at least two distinct assessment kinds, each score >= 0.7"}
        op.bulk_insert(concepts, [{"id": concept_id, "title": title, "description": description, "prerequisites": prerequisites, "rubric": rubric, "revisit": revisit}])
        op.bulk_insert(assessments, [{"concept_id": concept_id, "kind": "quiz", "prompt": f"Explain {title.lower()} in your own words.", "expected_keywords": keywords, "rubric": rubric}])


def downgrade() -> None:
    for index, table in [("ix_interview_sessions_owner_id", "interview_sessions"), ("ix_learning_evidence_attempt_id", "learning_evidence"), ("ix_learning_evidence_concept_id", "learning_evidence"), ("ix_learning_evidence_owner_id", "learning_evidence"), ("ix_assessment_attempts_concept_id", "assessment_attempts"), ("ix_assessment_attempts_assessment_id", "assessment_attempts"), ("ix_assessment_attempts_owner_id", "assessment_attempts"), ("ix_assessments_concept_id", "assessments"), ("ix_note_ai_settings_owner_id", "note_ai_settings"), ("ix_refinement_jobs_owner_id", "refinement_jobs"), ("ix_refinement_jobs_note_id", "refinement_jobs"), ("ix_transcription_jobs_owner_id", "transcription_jobs"), ("ix_transcription_jobs_note_id", "transcription_jobs")]:
        op.drop_index(index, table_name=table)
    for table in ("interview_sessions", "learning_evidence", "assessment_attempts", "assessments", "concepts", "note_ai_settings", "refinement_jobs", "transcription_jobs"):
        op.drop_table(table)
