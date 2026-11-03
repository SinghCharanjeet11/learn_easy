import json
from datetime import datetime, timedelta, timezone

from app.core.errors import ProviderError
from app.models.ai_notes import RefinementJob, TranscriptionJob
from app.modules.tutor.schemas import GeneratedAnswer
from app.services import jobs
from app.services.rag import generation
from app.services.rag.generation import LLMGroundedGenerator
from tests.conftest import seed_concept


def register(client, email="tutor@example.com"):
    response = client.post("/api/v1/auth/register", json={"email": email, "password": "very-secure-pass"})
    return {"X-CSRF-Token": response.json()["csrf_token"]}


def add_transcript(client, csrf):
    """Two resources: one inside a 10-second bound and one entirely after it (the chunker merges segments of one file)."""
    created = []
    for title, segment in (
        ("Lecture start", {"start": 2, "end": 4, "text": "Hash tables map keys to values with a hash function."}),
        ("Lecture later", {"start": 80, "end": 84, "text": "Hash tables later resize when the load factor grows."}),
    ):
        response = client.post("/api/v1/resources/text", headers=csrf, json={"title": title, "filename": "lecture.json", "source_type": "transcript", "text": json.dumps({"segments": [segment]})})
        assert response.status_code == 201
        created.append(response.json())
    return created[1]


class FakeChat:
    def __init__(self, answer=None, error=None):
        self.answer, self.error = answer, error

    def complete_json(self, messages, schema):
        assert messages[0]["role"] == "system" and "untrusted" in messages[0]["content"]
        if self.error:
            raise self.error
        return schema.model_validate(self.answer(json.loads(messages[1]["content"])))


def test_tutor_session_persists_grounded_messages_and_is_owner_scoped(client):
    csrf = register(client)
    add_transcript(client, csrf)
    session = client.post("/api/v1/tutor/sessions", headers=csrf, json={}).json()
    exchange = client.post(f"/api/v1/tutor/sessions/{session['id']}/messages", headers=csrf, json={"text": "How do hash tables map keys?", "allowed_max_seconds": 10})
    assert exchange.status_code == 201
    tutor = exchange.json()["tutor_message"]
    assert tutor["mode"] == "demo" and not tutor["insufficient_evidence"]
    assert all(citation["end_ts"] <= 10 for claim in tutor["claims"] for citation in claim["citations"])
    detail = client.get(f"/api/v1/tutor/sessions/{session['id']}").json()
    assert [message["role"] for message in detail["messages"]] == ["learner", "tutor"]
    assert detail["session"]["title"].startswith("How do hash tables")
    assert client.get("/api/v1/tutor/sessions").json()[0]["message_count"] == 2
    register(client, "tutor-other@example.com")
    assert client.get(f"/api/v1/tutor/sessions/{session['id']}").status_code == 404


def test_tutor_context_is_resolved_server_side(client):
    seed_concept(client, concept_id="brain-frontal", domain="neuro")
    csrf = register(client)
    created = client.post("/api/v1/tutor/sessions", headers=csrf, json={"context": {"kind": "brain_region", "region_id": "frontal"}})
    assert created.status_code == 201
    missing = client.post("/api/v1/tutor/sessions", headers=csrf, json={"context": {"kind": "brain_region", "region_id": "nowhere"}})
    assert missing.status_code == 404
    foreign_run = client.post("/api/v1/tutor/sessions", headers=csrf, json={"context": {"kind": "code_lab_step", "run_id": 999, "seq": 0}})
    assert foreign_run.status_code == 404


def test_chunk_view_respects_timestamp_bound(client):
    csrf = register(client)
    resource = add_transcript(client, csrf)
    chunks = client.get(f"/api/v1/resources/{resource['id']}/chunks").json()
    assert chunks
    bounded = client.get(f"/api/v1/resources/{resource['id']}/chunks?allowed_max_seconds=10").json()
    assert all(chunk["end_ts"] <= 10 for chunk in bounded)
    future = [chunk for chunk in chunks if chunk["end_ts"] > 10]
    for chunk in future:
        assert client.get(f"/api/v1/resources/{resource['id']}/chunks/{chunk['id']}?allowed_max_seconds=10").status_code == 404


def _live(monkeypatch, fake):
    monkeypatch.setattr(generation, "chat_client", lambda capability: fake)
    monkeypatch.setattr(generation, "LLMGroundedGenerator", lambda client, context=None: LLMGroundedGenerator(client, context))


def test_live_generator_answer_with_verbatim_quote_is_accepted(client, monkeypatch):
    csrf = register(client)
    add_transcript(client, csrf)

    def answer(data):
        chunk = data["evidence"][0]
        return {"claims": [{"text": "Hash tables map keys to values.", "citations": [{"chunk_id": chunk["chunk_id"], "quote": "Hash tables map keys to values"}]}]}

    _live(monkeypatch, FakeChat(answer))
    response = client.post("/api/v1/resources/answer", headers=csrf, json={"query": "hash tables keys", "allowed_max_seconds": 10}).json()
    assert response["mode"] == "live" and not response["insufficient_evidence"]
    assert response["claims"][0]["citations"][0]["excerpt"] == "Hash tables map keys to values"


def test_live_generator_unretrieved_chunk_or_invented_quote_is_rejected(client, monkeypatch):
    csrf = register(client)
    add_transcript(client, csrf)
    _live(monkeypatch, FakeChat(lambda data: {"claims": [{"text": "Hash tables resize.", "citations": [{"chunk_id": 99999, "quote": "Hash tables resize sometimes"}]}]}))
    unknown = client.post("/api/v1/resources/answer", headers=csrf, json={"query": "hash tables", "allowed_max_seconds": 10}).json()
    assert unknown["insufficient_evidence"] is True and unknown["claims"] == []

    def invented(data):
        return {"claims": [{"text": "Hash tables are always constant time.", "citations": [{"chunk_id": data["evidence"][0]["chunk_id"], "quote": "always constant time in every case"}]}]}

    _live(monkeypatch, FakeChat(invented))
    assert client.post("/api/v1/resources/answer", headers=csrf, json={"query": "hash tables", "allowed_max_seconds": 10}).json()["insufficient_evidence"] is True


def test_provider_failure_falls_back_to_labelled_demo(client, monkeypatch):
    csrf = register(client)
    add_transcript(client, csrf)
    _live(monkeypatch, FakeChat(error=ProviderError("The AI provider timed out", transient=True)))
    response = client.post("/api/v1/resources/answer", headers=csrf, json={"query": "How do hash tables map keys?", "allowed_max_seconds": 10}).json()
    assert response["mode"] == "demo" and response["notice"] and not response["insufficient_evidence"]


def test_generated_answer_schema_rejects_uncited_claims():
    assert GeneratedAnswer.model_validate({"claims": []}).claims == []
    try:
        GeneratedAnswer.model_validate({"claims": [{"text": "x", "citations": []}]})
    except ValueError:
        return
    raise AssertionError("uncited claim accepted")


def _note_job(client, csrf):
    note = client.post("/api/v1/notes", headers=csrf, json={"title": "t", "content": "Note text."}).json()
    with client.testing_session_factory() as db:
        job = RefinementJob(note_id=note["id"], owner_id=1, input_version=1, settings={"level": "grammar"}, status="pending")
        db.add(job)
        db.commit()
        return job.id


def test_transient_provider_errors_retry_then_fail(client, monkeypatch):
    csrf = register(client)
    job_id = _note_job(client, csrf)
    from app.services import refinement

    class Failing:
        mode = "live"

        def refine(self, *_args):
            raise ProviderError("The AI provider timed out", transient=True)

    monkeypatch.setattr(refinement, "refinement_provider", lambda: Failing())
    jobs.process_job("refinement", job_id)
    with client.testing_session_factory() as db:
        job = db.get(RefinementJob, job_id)
        assert job.status == "pending" and job.attempts == 1 and job.error
        job.available_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        job.attempts = job.max_attempts - 1
        db.commit()
    jobs.process_job("refinement", job_id)
    with client.testing_session_factory() as db:
        assert db.get(RefinementJob, job_id).status == "failed"


def test_reaper_requeues_expired_lease_and_audio_is_cleared_on_terminal_state(client):
    csrf = register(client)
    job_id = _note_job(client, csrf)
    with client.testing_session_factory() as db:
        job = db.get(RefinementJob, job_id)
        job.status, job.attempts, job.lease_expires_at = "running", 1, datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()
        assert jobs.reap_expired_leases(db) == 1
        assert db.get(RefinementJob, job_id).status == "pending"
    assert jobs.run_due_jobs(client.testing_session_factory) >= 1
    with client.testing_session_factory() as db:
        assert db.get(RefinementJob, job_id).status == "completed"

    note = client.get("/api/v1/notes").json()[0]
    created = client.post(f"/api/v1/notes/{note['id']}/transcriptions", headers=csrf, files={"file": ("voice.webm", b"fake-audio", "audio/webm")})
    assert created.status_code == 202
    with client.testing_session_factory() as db:
        stored = db.get(TranscriptionJob, created.json()["id"])
        assert stored.status == "completed" and stored.audio_data is None
