from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.api.pagination import Page, page_params, set_total
from app.core.modes import capability_mode, uses_capability
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.learning import InterviewSession
from app.models.user import User
from app.repositories import learning as repository
from app.schemas.learning import AssessmentCard, AssessmentResult, EvidenceCreate, InterviewAnswer, InterviewSessionResponse, InterviewStart, LearningHome, MisconceptionFollowup, RecentLearningSession, SpatialAnswer
from app.services import assessment, interview, recommendations

router = APIRouter(prefix="/learning", tags=["adaptive-learning"])
write_limit = Depends(rate_limit("learning-write"))


@router.get("/home", response_model=LearningHome)
def home(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> LearningHome:
    return recommendations.learning_home(db, user.id).model_copy(update={"mode": capability_mode("assessment")})


@router.get("/domains", response_model=list[str])
def domains(db: Session = Depends(get_db), _user: User = Depends(get_current_user)) -> list[str]:
    return repository.domains(db)


@router.get("/assessments", response_model=list[AssessmentCard])
def list_assessments(domain: str | None = None, db: Session = Depends(get_db), _user: User = Depends(get_current_user)) -> list[AssessmentCard]:
    return [AssessmentCard(id=item.id, concept_id=item.concept_id, kind=item.kind, prompt=item.prompt, rubric=item.rubric) for item in repository.list_assessments(db, domain)]


@router.post("/evidence", response_model=AssessmentResult, dependencies=[Depends(require_csrf), write_limit, Depends(uses_capability("assessment"))])
def submit_evidence(payload: EvidenceCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AssessmentResult:
    return assessment.submit_evidence(db, user.id, payload)


@router.post("/spatial-answers", response_model=AssessmentResult, dependencies=[Depends(require_csrf), write_limit])
def submit_spatial_answer(payload: SpatialAnswer, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AssessmentResult:
    return assessment.submit_spatial_answer(db, user.id, payload.target_region_id, payload.chosen_region_id)


@router.get("/misconceptions/{concept_id}", response_model=MisconceptionFollowup | None)
def misconception(concept_id: str, db: Session = Depends(get_db), _user: User = Depends(get_current_user)) -> dict | None:
    return interview.misconception_followup(db, concept_id)


@router.get("/interviews", response_model=list[RecentLearningSession])
def list_interviews(response: Response, page: Page = Depends(page_params), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[InterviewSession]:
    sessions, total = repository.list_interviews(db, user.id, page.limit, page.offset)
    set_total(response, total)
    return sessions


@router.get("/interviews/recent", response_model=list[RecentLearningSession])
def recent_interviews(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[InterviewSession]:
    return repository.list_interviews(db, user.id, 5, 0)[0]


@router.post("/interviews", response_model=InterviewSessionResponse, status_code=201, dependencies=[Depends(require_csrf), Depends(rate_limit("ai")), Depends(uses_capability("assessment"))])
def create_interview(payload: InterviewStart, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> InterviewSession:
    return interview.start_interview(db, user.id, payload.target_role, payload.domains)


@router.get("/interviews/{session_id}", response_model=InterviewSessionResponse)
def get_interview(session_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> InterviewSession:
    return interview.require_interview(db, user.id, session_id)


@router.post("/interviews/{session_id}/answers", response_model=InterviewSessionResponse, dependencies=[Depends(require_csrf), Depends(rate_limit("ai"))])
def add_interview_answer(session_id: int, payload: InterviewAnswer, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> InterviewSession:
    return interview.answer_interview(db, user.id, session_id, payload.question_index, payload.response)
