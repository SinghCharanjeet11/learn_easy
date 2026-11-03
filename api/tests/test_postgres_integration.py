"""Behaviour that only PostgreSQL exercises: pgvector + FTS retrieval, shared rate limits, SKIP LOCKED claims."""
import json
import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.rate_limit import memory_store
from app.db.session import get_db
from app.main import create_app
from app.services import jobs
from tests.test_migrations import _run_chain

pytestmark = pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="set TEST_DATABASE_URL to an empty PostgreSQL+pgvector database")


@pytest.fixture
def pg_client(monkeypatch):
    url = os.environ["TEST_DATABASE_URL"]
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    _run_chain(monkeypatch, url)
    factory = sessionmaker(bind=engine, autoflush=False)
    monkeypatch.setattr(jobs, "SessionLocal", factory)
    monkeypatch.setattr("app.db.session.engine", engine)
    memory_store.clear()

    def override():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    application = create_app()
    application.dependency_overrides[get_db] = override
    with TestClient(application) as client:
        client.factory = factory
        yield client
    engine.dispose()


def _register(client, email="pg@example.com"):
    return {"X-CSRF-Token": client.post("/api/v1/auth/register", json={"email": email, "password": "very-secure-pass"}).json()["csrf_token"]}


def test_pgvector_and_fts_retrieval_respect_owner_and_timestamp(pg_client):
    csrf = _register(pg_client)
    for title, segment in (("Early", {"start": 2, "end": 4, "text": "Alpha particles carry positive charge."}), ("Late", {"start": 80, "end": 84, "text": "Alpha decay emits helium nuclei."})):
        assert pg_client.post("/api/v1/resources/text", headers=csrf, json={"title": title, "filename": "t.json", "source_type": "transcript", "text": json.dumps({"segments": [segment]})}).status_code == 201
    with pg_client.factory() as db:
        assert db.execute(text("SELECT count(*) FROM resource_chunks WHERE embedding IS NOT NULL AND embedding_model = 'demo-hash-v1'")).scalar() == 2
    bounded = pg_client.post("/api/v1/resources/search", headers=csrf, json={"query": "alpha", "allowed_max_seconds": 10}).json()["results"]
    assert {item["resource_title"] for item in bounded} == {"Early"}
    unbounded = pg_client.post("/api/v1/resources/search", headers=csrf, json={"query": "alpha"}).json()["results"]
    assert {item["resource_title"] for item in unbounded} == {"Early", "Late"}
    other = _register(pg_client, "pg-other@example.com")
    assert pg_client.post("/api/v1/resources/search", headers=other, json={"query": "alpha"}).json()["results"] == []


def test_postgres_rate_limit_store_counts_atomically(pg_client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "rate_limit_backend", "postgres")
    monkeypatch.setattr(settings, "rate_limit_lab", "3/60")
    csrf = _register(pg_client)
    body = {"ops": [{"op_id": "c", "op": "create", "source_line": 1, "values": [1]}]}
    codes = [pg_client.post("/api/v1/code-lab/linked-list/run", headers=csrf, json=body).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    with pg_client.factory() as db:
        assert db.execute(text("SELECT max(count) FROM rate_limit_buckets")).scalar() == 4


def test_skip_locked_claim_never_returns_a_locked_job(pg_client, monkeypatch):
    monkeypatch.setattr(get_settings(), "jobs_inline", False)
    csrf = _register(pg_client)
    note = pg_client.post("/api/v1/notes", headers=csrf, json={"title": "t", "content": "text"}).json()
    for _ in range(2):
        assert pg_client.post(f"/api/v1/notes/{note['id']}/refinements", headers=csrf, json={"input_version": 1, "level": "grammar"}).status_code == 202
    holder = pg_client.factory()
    locked = holder.execute(text("SELECT id FROM refinement_jobs ORDER BY id LIMIT 1 FOR UPDATE")).scalar()
    with pg_client.factory() as db:
        claimed = jobs.claim_next(db, "refinement")
    assert claimed is not None and claimed != locked
    holder.rollback()
    holder.close()
    assert jobs.run_due_jobs(pg_client.factory) == 2
