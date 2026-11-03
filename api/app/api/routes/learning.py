from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.rate_limit import check_route_rate_limit
from app.db.session import get_db
from app.models.learning import InterviewSession
from app.models.user import User
from app.schemas.learning import AssessmentCard, AssessmentResult, EvidenceCreate, InterviewAnswer, InterviewSessionResponse, InterviewStart, LearningHome, MisconceptionFollowup, RecentLearningSession
from app.services import learning as service

router = APIRouter(prefix="/learning", tags=["adaptive-learning"])


@router.get("/home", response_model=LearningHome)
def home(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> LearningHome:
    return service.learning_home(db, user.id)


@router.get("/assessments", response_model=list[AssessmentCard])
def list_assessments(db: Session = Depends(get_db), _user: User = Depends(get_current_user)) -> list[AssessmentCard]:
    return [AssessmentCard(id=item.id, concept_id=item.concept_id, kind=item.kind, prompt=item.prompt, rubric=item.rubric) for item in service.assessments(db)]


@router.get("/interviews/recent", response_model=list[RecentLearningSession])
def recent_interviews(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[InterviewSession]:
    return service.recent_interviews(db, user.id)


@router.post("/evidence", response_model=AssessmentResult, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def submit_evidence(payload: EvidenceCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AssessmentResult:
    return service.submit_evidence(db, user.id, payload)


@router.get("/misconceptions/{concept_id}", response_model=MisconceptionFollowup | None)
def misconception(concept_id: str, _user: User = Depends(get_current_user)) -> dict | None:
    return service.misconception_followup(concept_id)


@router.post("/interviews", response_model=InterviewSessionResponse, status_code=201, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def create_interview(payload: InterviewStart, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> InterviewSession:
    return service.start_interview(db, user.id, payload.target_role)


@router.post("/interviews/{session_id}/answers", response_model=InterviewSessionResponse, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def add_interview_answer(session_id: int, payload: InterviewAnswer, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> InterviewSession:
    return service.answer_interview(db, user.id, session_id, payload.question_index, payload.response)
