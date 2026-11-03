from collections import defaultdict

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.learning import Assessment, Concept, InterviewSession, LearningEvidence, Misconception


def list_concepts(db: Session, domain: str | None = None) -> list[Concept]:
    statement = select(Concept)
    if domain:
        statement = statement.where(Concept.domain == domain)
    return list(db.scalars(statement.order_by(Concept.title)))


def domains(db: Session) -> list[str]:
    return list(db.scalars(select(Concept.domain).distinct().order_by(Concept.domain)))


def evidence_by_concept(db: Session, owner_id: int) -> dict[str, list[LearningEvidence]]:
    """All of an owner's evidence in one query, grouped by concept (oldest first)."""
    grouped: dict[str, list[LearningEvidence]] = defaultdict(list)
    for item in db.scalars(select(LearningEvidence).where(LearningEvidence.owner_id == owner_id).order_by(LearningEvidence.created_at, LearningEvidence.id)):
        grouped[item.concept_id].append(item)
    return grouped


def evidence_for(db: Session, owner_id: int, concept_id: str) -> list[LearningEvidence]:
    return list(db.scalars(select(LearningEvidence).where(LearningEvidence.owner_id == owner_id, LearningEvidence.concept_id == concept_id).order_by(LearningEvidence.created_at, LearningEvidence.id)))


def list_assessments(db: Session, domain: str | None = None) -> list[Assessment]:
    statement = select(Assessment)
    if domain:
        statement = statement.join(Concept, Concept.id == Assessment.concept_id).where(Concept.domain == domain)
    return list(db.scalars(statement.order_by(Assessment.id)))


def misconception_for(db: Session, concept_id: str) -> Misconception | None:
    return db.scalar(select(Misconception).where(Misconception.concept_id == concept_id).order_by(Misconception.id).limit(1))


def get_interview(db: Session, owner_id: int, session_id: int) -> InterviewSession | None:
    return db.scalar(select(InterviewSession).where(InterviewSession.id == session_id, InterviewSession.owner_id == owner_id))


def list_interviews(db: Session, owner_id: int, limit: int, offset: int) -> tuple[list[InterviewSession], int]:
    statement = select(InterviewSession).where(InterviewSession.owner_id == owner_id)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(InterviewSession.id).subquery())) or 0
    return list(db.scalars(statement.order_by(InterviewSession.created_at.desc(), InterviewSession.id.desc()).limit(limit).offset(offset))), total
