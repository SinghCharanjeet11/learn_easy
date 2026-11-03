from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.tutor import TutorMessage, TutorSession


def get_session(db: Session, owner_id: int, session_id: int) -> TutorSession | None:
    return db.scalar(select(TutorSession).where(TutorSession.id == session_id, TutorSession.owner_id == owner_id))


def list_sessions(db: Session, owner_id: int, limit: int, offset: int) -> tuple[list[tuple[TutorSession, int]], int]:
    counts = select(TutorMessage.session_id, func.count(TutorMessage.id).label("message_count")).group_by(TutorMessage.session_id).subquery()
    statement = (
        select(TutorSession, func.coalesce(counts.c.message_count, 0))
        .outerjoin(counts, counts.c.session_id == TutorSession.id)
        .where(TutorSession.owner_id == owner_id)
    )
    total = db.scalar(select(func.count()).select_from(TutorSession).where(TutorSession.owner_id == owner_id)) or 0
    rows = db.execute(statement.order_by(TutorSession.updated_at.desc(), TutorSession.id.desc()).limit(limit).offset(offset))
    return [(session, int(count)) for session, count in rows], total


def list_messages(db: Session, owner_id: int, session_id: int) -> list[TutorMessage]:
    return list(db.scalars(select(TutorMessage).where(TutorMessage.session_id == session_id, TutorMessage.owner_id == owner_id).order_by(TutorMessage.id)))
