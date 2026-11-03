from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pydantic import ValidationError
import pytest

from app.db.base import Base
from app.models.ai_notes import RefinementJob
from app.models.learning import Concept, InterviewSession, LearningEvidence
from app.models.note import Note
from app.models.user import User
from app.schemas.learning import EvidenceCreate
from app.schemas.note_ai import DiagramSpec
from app.services import note_ai
from app.services.diagrams import suggest_diagram
from app.services.learning import answer_interview, derive_evidence_state, learning_home


def _db(monkeypatch=None):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    if monkeypatch:
        monkeypatch.setattr(note_ai, "SessionLocal", factory)
    return engine, factory


def _concept(db):
    concept = Concept(id="ll-node-pointer", title="Nodes and pointers", description="Pointer connections", prerequisites=[], rubric={"keywords": ["node", "pointer"]}, revisit={"type": "code", "path": "/code-lab"})
    db.add(concept); db.commit()
    return concept


def test_refinement_preserves_raw_and_stale_job_is_discarded(monkeypatch):
    engine, factory = _db(monkeypatch)
    with factory() as db:
        user = User(email="ai@example.com", password_hash="unused")
        db.add(user); db.flush()
        note = Note(owner_id=user.id, title="Pointers", content="Use `nextPtr` and $O(n)$ for traversal.", version=1)
        db.add(note); db.flush()
        job = RefinementJob(note_id=note.id, owner_id=user.id, input_version=1, settings={"level": "organize"}, status="pending")
        db.add(job); db.commit(); note_id, job_id = note.id, job.id

    note_ai.run_refinement_job(job_id)
    with factory() as db:
        note = db.get(Note, note_id); job = db.get(RefinementJob, job_id)
        assert note.content == "Use `nextPtr` and $O(n)$ for traversal."
        assert job.status == "completed" and job.output == note.content and job.mode == "demo"
        note.content = "Newer user text"; note.version += 1
        stale = RefinementJob(note_id=note.id, owner_id=note.owner_id, input_version=1, settings={"level": "grammar"}, status="pending")
        db.add(stale); db.commit(); stale_id = stale.id
    note_ai.run_refinement_job(stale_id)
    with factory() as db:
        assert db.get(RefinementJob, stale_id).status == "stale"
        assert db.get(Note, note_id).content == "Newer user text"
    engine.dispose()


def test_protected_code_formula_and_identifiers_are_masked_and_restored():
    original = "Use `nextPtr` with $O(n)$; keep `snake_case` stable."
    masked = note_ai.mask_technical_content(original)
    assert "nextPtr" not in masked.text and "O(n)" not in masked.text and "snake_case" not in masked.text
    assert masked.restore_and_verify("A refined note: " + masked.text).endswith(original)
    token = next(iter(masked.spans))
    with pytest.raises(ValueError):
        masked.restore_and_verify(masked.text.replace(token, "changed"))


def test_diagram_spec_validation_and_vague_note_refusal():
    with pytest.raises(ValidationError):
        DiagramSpec(type="flowchart", nodes=[{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], edges=[{"id": "e", "source": "a", "target": "missing"}])
    with pytest.raises(ValidationError):
        DiagramSpec(type="flowchart", nodes=[{"id": "a", "label": "A"}, {"id": "a", "label": "B"}], edges=[{"id": "e", "source": "a", "target": "a"}])
    with pytest.raises(ValidationError):
        DiagramSpec(type="unknown", nodes=[{"id": "a", "label": "A"}, {"id": "b", "label": "B"}], edges=[{"id": "e", "source": "a", "target": "b"}])
    with pytest.raises(ValidationError):
        DiagramSpec(type="flowchart", nodes=[{"id": f"n{i}", "label": "Node"} for i in range(31)], edges=[{"id": "e", "source": "n0", "target": "n1"}])
    assert suggest_diagram("This is vague.").type == "none"
    note = "Linked lists connect nodes with next pointers. Insertion changes the predecessor link. Deletion bypasses the removed node."
    suggestion = suggest_diagram(note)
    assert suggestion.type == "diagram" and all(node.label in note for node in suggestion.spec.nodes)
    assert "<script>" not in suggestion.mermaid


def test_evidence_state_rule_requires_distinct_assessment_signals():
    assert derive_evidence_state([])[0] == "not_assessed"
    weak = LearningEvidence(score=0.3, kind="quiz")
    assert derive_evidence_state([weak])[0] == "uncertain"
    one_strong = LearningEvidence(score=1.0, kind="quiz")
    assert derive_evidence_state([one_strong])[0] == "developing"
    another = LearningEvidence(score=0.8, kind="teach_back")
    assert derive_evidence_state([one_strong, another])[0] == "demonstrated"


def test_user_cannot_read_another_users_interview(client):
    first = client.post("/api/v1/auth/register", json={"email": "first-interview@example.com", "password": "very-secure-pass"}).json()
    session = client.post("/api/v1/learning/interviews", json={"target_role": "Software Engineer"}, headers={"X-CSRF-Token": first["csrf_token"]})
    assert session.status_code == 201
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": first["csrf_token"]})
    second = client.post("/api/v1/auth/register", json={"email": "second-interview@example.com", "password": "very-secure-pass"}).json()
    response = client.post(f"/api/v1/learning/interviews/{session.json()['id']}/answers", json={"question_index": 0, "response": "A node has a pointer."}, headers={"X-CSRF-Token": second["csrf_token"]})
    assert response.status_code == 404


def test_recent_interviews_are_owner_scoped(client):
    first = client.post("/api/v1/auth/register", json={"email": "recent-one@example.com", "password": "very-secure-pass"}).json()
    csrf = {"X-CSRF-Token": first["csrf_token"]}
    owned = client.post("/api/v1/learning/interviews", json={"target_role": "Frontend Developer"}, headers=csrf)
    assert owned.status_code == 201
    client.post("/api/v1/auth/logout", headers=csrf)
    second = client.post("/api/v1/auth/register", json={"email": "recent-two@example.com", "password": "very-secure-pass"}).json()
    response = client.get("/api/v1/learning/interviews/recent")
    assert response.status_code == 200
    assert response.json() == []
    assert response.json() != [{"id": owned.json()["id"], "target_role": "Frontend Developer", "status": "in_progress", "created_at": owned.json()["created_at"], "mode": "demo"}]


def test_user_cannot_generate_diagram_from_another_users_note(client):
    first = client.post("/api/v1/auth/register", json={"email": "diagram-owner@example.com", "password": "very-secure-pass"}).json()
    created = client.post("/api/v1/notes", json={"title": "Private", "content": "Linked lists connect nodes. Insertion changes links. Deletion removes a node."}, headers={"X-CSRF-Token": first["csrf_token"]})
    assert created.status_code == 201
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": first["csrf_token"]})
    second = client.post("/api/v1/auth/register", json={"email": "diagram-reader@example.com", "password": "very-secure-pass"}).json()
    response = client.post(f"/api/v1/notes/{created.json()['id']}/diagram", json={}, headers={"X-CSRF-Token": second["csrf_token"]})
    assert response.status_code == 404


def test_interview_records_rubric_and_adds_targeted_followup():
    engine, factory = _db()
    with factory() as db:
        user = User(email="interview-answer@example.com", password_hash="unused")
        concept = Concept(id="ll-node-pointer", title="Nodes and pointers", description="A node and pointer.", prerequisites=[], rubric={"keywords": ["node", "pointer"]}, revisit={"type": "code", "path": "/code-lab"})
        db.add_all([user, concept]); db.flush()
        session = InterviewSession(owner_id=user.id, target_role="Engineer", questions=[{"concept_id": concept.id, "prompt": "Explain pointers."}], answers=[], scorecard={}, status="in_progress", mode="demo")
        db.add(session); db.commit()
        result = answer_interview(db, user.id, session.id, 0, "I am not sure.")
        assert result.mode == "demo" and len(result.answers) == 1
        assert len(result.questions) == 2 and "follow-up" in result.questions[1]["prompt"].casefold()
        assert result.scorecard["weak_concepts"] == [concept.id]
        assert db.scalar(select(LearningEvidence).where(LearningEvidence.owner_id == user.id, LearningEvidence.kind == "interview")) is not None
    engine.dispose()


def test_recommendations_cite_own_evidence_and_never_leak_to_another_owner():
    engine, factory = _db()
    with factory() as db:
        first = User(email="evidence-one@example.com", password_hash="unused")
        second = User(email="evidence-two@example.com", password_hash="unused")
        concept = Concept(id="ll-node-pointer", title="Nodes and pointers", description="A node and pointer.", prerequisites=[], rubric={"keywords": ["node", "pointer"]}, revisit={"type": "code", "path": "/code-lab"})
        db.add_all([first, second, concept]); db.flush()
        evidence = LearningEvidence(owner_id=first.id, concept_id=concept.id, kind="quiz", score=0.4, state="uncertain", explanation="One weak quiz result", revisit={"type": "lab", "path": "/code-lab"})
        db.add(evidence); db.commit()
        first_home = learning_home(db, first.id)
        second_home = learning_home(db, second.id)
        recommendation = next(item for item in first_home.recommendations if item.concept_id == concept.id)
        second_progress = next(item for item in second_home.concepts if item.id == concept.id)
        assert recommendation.evidence_id == evidence.id and recommendation.revisit["path"] == "/code-lab"
        assert second_progress.state == "not_assessed" and second_home.recommendations == []
    engine.dispose()


def test_note_refinement_and_voice_jobs_are_demo_labeled_and_owner_scoped(client, monkeypatch):
    from app.models.ai_notes import TranscriptionJob

    monkeypatch.setattr(note_ai, "SessionLocal", client.testing_session_factory)
    first = client.post("/api/v1/auth/register", json={"email": "note-ai-owner@example.com", "password": "very-secure-pass"}).json()
    csrf = {"X-CSRF-Token": first["csrf_token"]}
    note = client.post("/api/v1/notes", json={"title": "Technical note", "content": "Use `nextPtr` and $O(n)$ when traversing."}, headers=csrf)
    assert note.status_code == 201
    note_id = note.json()["id"]
    created_refinement = client.post(f"/api/v1/notes/{note_id}/refinements", json={"input_version": note.json()["version"], "level": "grammar"}, headers=csrf)
    assert created_refinement.status_code == 202 and created_refinement.json()["mode"] == "demo"
    refinement = client.get(f"/api/v1/notes/{note_id}/refinements/{created_refinement.json()['id']}")
    assert refinement.json()["status"] == "completed"
    assert refinement.json()["output"] == note.json()["content"]
    unchanged = client.get(f"/api/v1/notes/{note_id}").json()
    assert unchanged["content"] == note.json()["content"]

    transcription = client.post(f"/api/v1/notes/{note_id}/transcriptions", headers=csrf, files={"file": ("voice.webm", b"fake-audio", "audio/webm")})
    assert transcription.status_code == 202
    job = client.get(f"/api/v1/notes/{note_id}/transcriptions/{transcription.json()['id']}")
    assert job.status_code == 200 and job.json()["mode"] == "demo" and job.json()["status"] == "completed"
    with client.testing_session_factory() as db:
        stored = db.get(TranscriptionJob, transcription.json()["id"])
        assert stored.audio_data is None

    client.post("/api/v1/auth/logout", headers=csrf)
    second = client.post("/api/v1/auth/register", json={"email": "note-ai-reader@example.com", "password": "very-secure-pass"}).json()
    forbidden = client.get(f"/api/v1/notes/{note_id}/refinements/{created_refinement.json()['id']}")
    assert forbidden.status_code == 404
