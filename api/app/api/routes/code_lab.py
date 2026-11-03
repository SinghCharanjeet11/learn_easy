from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.api.pagination import Page, page_params, set_total
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.code_lab import CodeLabRun
from app.models.user import User
from app.schemas.code_lab import (
    LabModuleInfo,
    LabRunDetail,
    LabRunSummary,
    LinkedListRunRequest,
    LinkedListRunResponse,
    PredictionRequest,
    PredictionResult,
    QueueRunRequest,
    QueueRunResponse,
    StackRunRequest,
    StackRunResponse,
)
from app.services.code_lab import runs
from app.services.code_lab.registry import MODULES

router = APIRouter(prefix="/code-lab", tags=["code-lab"])
run_dependencies = [Depends(require_csrf), Depends(rate_limit("lab"))]


def _summary(run: CodeLabRun) -> LabRunSummary:
    return LabRunSummary(id=run.id, module_id=run.module_id, event_count=len(run.events), has_error=run.has_error, created_at=run.created_at)


@router.get("/modules", response_model=list[LabModuleInfo])
def modules(_user: User = Depends(get_current_user)) -> list[LabModuleInfo]:
    return [LabModuleInfo(id=spec.id, title=spec.title, description=spec.description, ops=spec.ops, event_types=list(spec.event_types), max_ops=100, max_items=spec.max_items, max_events=spec.max_events) for spec in MODULES.values()]


@router.post("/linked-list/run", response_model=LinkedListRunResponse, dependencies=run_dependencies)
def run_linked_list_route(payload: LinkedListRunRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> LinkedListRunResponse:
    run, events, final_state = runs.execute(db, user.id, "linked-list", payload)
    return LinkedListRunResponse(run_id=run.id, events=events, final_state=final_state)


@router.post("/stack/run", response_model=StackRunResponse, dependencies=run_dependencies)
def run_stack_route(payload: StackRunRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> StackRunResponse:
    run, events, final_state = runs.execute(db, user.id, "stack", payload)
    return StackRunResponse(run_id=run.id, events=events, final_state=final_state)


@router.post("/queue/run", response_model=QueueRunResponse, dependencies=run_dependencies)
def run_queue_route(payload: QueueRunRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> QueueRunResponse:
    run, events, final_state = runs.execute(db, user.id, "queue", payload)
    return QueueRunResponse(run_id=run.id, events=events, final_state=final_state)


@router.get("/runs", response_model=list[LabRunSummary])
def list_runs(response: Response, module_id: str | None = None, page: Page = Depends(page_params), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[LabRunSummary]:
    items, total = runs.list_runs(db, user.id, module_id, page.limit, page.offset)
    set_total(response, total)
    return [_summary(item) for item in items]


@router.get("/runs/{run_id}", response_model=LabRunDetail)
def get_run(run_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> LabRunDetail:
    run = runs.require_run(db, user.id, run_id)
    return LabRunDetail(**_summary(run).model_dump(), program=run.program, events=run.events, final_state=run.final_state)


@router.post("/runs/{run_id}/predictions", response_model=PredictionResult, status_code=201, dependencies=[Depends(require_csrf), Depends(rate_limit("learning-write"))])
def predict(run_id: int, payload: PredictionRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> PredictionResult:
    prediction, event, concept_id, state = runs.predict(db, user.id, run_id, payload.seq, payload.predicted_type)
    return PredictionResult(correct=prediction.correct, actual_event=event, concept_id=concept_id, evidence_state=state)
