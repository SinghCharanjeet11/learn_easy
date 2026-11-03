"""Tutor sessions: persisted conversations whose tutor turns are grounded, citation-verified answers."""
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.code_lab import CodeLabRun
from app.models.learning import Concept
from app.models.tutor import TutorMessage, TutorSession
from app.modules.tutor.schemas import TutorContext, TutorMessageResponse, TutorSessionSummary
from app.repositories import tutor as repository
from app.services.rag.generation import grounded_answer


def resolve_context(db: Session, owner_id: int, context: TutorContext) -> dict | None:
    """Turn a context reference into server-side facts. Client-supplied prose is never used as context."""
    if context.kind == "brain_region":
        concept = db.get(Concept, f"brain-{context.region_id}")
        if concept is None:
            raise NotFound("Region not found")
        return {"kind": "brain_region", "region": concept.title, "summary": concept.description}
    if context.kind == "code_lab_step":
        run = db.get(CodeLabRun, context.run_id)
        if run is None or run.owner_id != owner_id or context.seq is None or context.seq >= len(run.events):
            raise NotFound("Code Lab step not found")
        return {"kind": "code_lab_step", "module": run.module_id, "event": run.events[context.seq]}
    return None


def summary(session: TutorSession, message_count: int) -> TutorSessionSummary:
    return TutorSessionSummary(
        id=session.id, title=session.title, context=TutorContext.model_validate(session.context or {}),
        message_count=message_count, created_at=session.created_at, updated_at=session.updated_at,
    )


def create_session(db: Session, owner_id: int, title: str | None, context: TutorContext) -> TutorSession:
    resolve_context(db, owner_id, context)  # validates ownership and existence up front
    session = TutorSession(owner_id=owner_id, title=(title or "New tutor session")[:160], context=context.model_dump())
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def require_session(db: Session, owner_id: int, session_id: int) -> TutorSession:
    session = repository.get_session(db, owner_id, session_id)
    if session is None:
        raise NotFound("Tutor session not found")
    return session


def delete_session(db: Session, owner_id: int, session_id: int) -> None:
    db.delete(require_session(db, owner_id, session_id))
    db.commit()


def post_message(db: Session, owner_id: int, session_id: int, text: str, allowed_max_seconds: float | None, top_k: int) -> tuple[TutorMessage, TutorMessage]:
    session = require_session(db, owner_id, session_id)
    context = resolve_context(db, owner_id, TutorContext.model_validate(session.context or {}))
    result = grounded_answer(db, owner_id, text, allowed_max_seconds, top_k, context=context)
    answer = result.response
    learner = TutorMessage(session_id=session.id, owner_id=owner_id, role="learner", text=text, claims=[], insufficient_evidence=False, mode=answer.mode, allowed_max_seconds=allowed_max_seconds)
    tutor_text = answer.answer if result.notice is None else f"{answer.answer}\n\n{result.notice}"
    tutor = TutorMessage(
        session_id=session.id, owner_id=owner_id, role="tutor", text=tutor_text,
        claims=[claim.model_dump() for claim in answer.claims], insufficient_evidence=answer.insufficient_evidence,
        mode=answer.mode, allowed_max_seconds=allowed_max_seconds,
    )
    db.add_all([learner, tutor])
    if session.title == "New tutor session":
        session.title = text[:60]
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(learner)
    db.refresh(tutor)
    return learner, tutor


def message_response(message: TutorMessage) -> TutorMessageResponse:
    return TutorMessageResponse.model_validate(message)
