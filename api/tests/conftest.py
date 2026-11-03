import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.core.rate_limit import _attempts
from app.models.note import Folder, Note, NoteRevision, Tag  # noqa: F401
from app.models.ai_notes import NoteAISettings, RefinementJob, TranscriptionJob  # noqa: F401
from app.models.learning import Assessment, AssessmentAttempt, Concept, InterviewSession, LearningEvidence  # noqa: F401
from app.models.resource import LearningResource, ResourceChunk  # noqa: F401
from app.models.user import User  # noqa: F401


@pytest.fixture
def client():
    _attempts.clear()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)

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
