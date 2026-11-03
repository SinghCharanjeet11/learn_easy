from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.api.pagination import Page, page_params, set_total
from app.core.modes import uses_capability
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.user import User
from app.modules.tutor import service
from app.modules.tutor.schemas import TutorExchange, TutorMessageCreate, TutorSessionCreate, TutorSessionDetail, TutorSessionSummary
from app.repositories import tutor as repository

router = APIRouter(prefix="/tutor", tags=["tutor"])


@router.get("/sessions", response_model=list[TutorSessionSummary])
def list_sessions(response: Response, page: Page = Depends(page_params), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[TutorSessionSummary]:
    rows, total = repository.list_sessions(db, user.id, page.limit, page.offset)
    set_total(response, total)
    return [service.summary(session, count) for session, count in rows]


@router.post("/sessions", response_model=TutorSessionSummary, status_code=201, dependencies=[Depends(require_csrf)])
def create_session(payload: TutorSessionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TutorSessionSummary:
    return service.summary(service.create_session(db, user.id, payload.title, payload.context), 0)


@router.get("/sessions/{session_id}", response_model=TutorSessionDetail)
def get_session(session_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TutorSessionDetail:
    session = service.require_session(db, user.id, session_id)
    messages = repository.list_messages(db, user.id, session.id)
    return TutorSessionDetail(session=service.summary(session, len(messages)), messages=[service.message_response(item) for item in messages])


@router.delete("/sessions/{session_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_session(session_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    service.delete_session(db, user.id, session_id)
    return Response(status_code=204)


@router.post("/sessions/{session_id}/messages", response_model=TutorExchange, status_code=201, dependencies=[Depends(require_csrf), Depends(rate_limit("ai")), Depends(uses_capability("tutor"))])
def post_message(session_id: int, payload: TutorMessageCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TutorExchange:
    learner, tutor = service.post_message(db, user.id, session_id, payload.text, payload.allowed_max_seconds, payload.top_k)
    return TutorExchange(learner_message=service.message_response(learner), tutor_message=service.message_response(tutor))
