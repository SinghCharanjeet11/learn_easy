import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.core.rate_limit import memory_store
from app.services import jobs
import app.models  # noqa: F401


@pytest.fixture
def client(monkeypatch):
    memory_store.clear()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    # Inline jobs (JOBS_INLINE=true) run after the response; point them at the test database.
    monkeypatch.setattr(jobs, "SessionLocal", testing_session)

    def override_get_db():
        db = testing_session()
        try:
            yield db
        finally:
            db.close()

    application = create_app()
    application.dependency_overrides[get_db] = override_get_db
    with TestClient(application) as test_client:
        test_client.testing_session_factory = testing_session
        yield test_client
    Base.metadata.drop_all(engine)


def seed_concept(client, concept_id: str = "ll-node-pointer", domain: str = "dsa", keywords=("node", "pointer"), revisit=None):
    from app.models.learning import Assessment, Concept

    with client.testing_session_factory() as db:
        db.add(Concept(id=concept_id, title=concept_id.replace("-", " ").title(), description="Seeded for tests.", prerequisites=[], rubric={"keywords": list(keywords)}, revisit=revisit or {"type": "code", "path": "/code-lab"}, domain=domain))
        db.flush()
        db.add(Assessment(concept_id=concept_id, kind="quiz", prompt=f"Explain {concept_id}.", expected_keywords=list(keywords), rubric={"keywords": list(keywords)}))
        db.commit()
