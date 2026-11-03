from fastapi import APIRouter, Depends

from app.api.deps import get_current_user, require_csrf
from app.core.rate_limit import check_route_rate_limit
from app.models.user import User
from app.schemas.code_lab import LinkedListRunRequest, LinkedListRunResponse
from app.services.code_lab.linked_list import run_linked_list

router = APIRouter(prefix="/code-lab", tags=["code-lab"])


@router.post("/linked-list/run", response_model=LinkedListRunResponse, dependencies=[Depends(check_route_rate_limit)])
def run_linked_list_route(payload: LinkedListRunRequest, _user: User = Depends(get_current_user), _csrf: None = Depends(require_csrf)) -> LinkedListRunResponse:
    events, final_state = run_linked_list(payload)
    return LinkedListRunResponse(events=events, final_state=final_state)
