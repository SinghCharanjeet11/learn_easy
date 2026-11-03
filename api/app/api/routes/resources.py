from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.api.pagination import Page, page_params, set_total
from app.core.config import get_settings
from app.core.errors import NotFound
from app.core.modes import capability_mode, uses_capability
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.resource import LearningResource, ResourceChunk, ResourceSourceType
from app.models.user import User
from app.repositories import resources as repository
from app.schemas.resources import (
    GroundedAnswerResponse,
    ReindexResponse,
    ResourceChunkResponse,
    ResourceResponse,
    ResourceSearchRequest,
    ResourceSearchResponse,
    ResourceSource,
    ResourceTextCreate,
)
from app.services import jobs
from app.services.rag import ingestion
from app.services.rag.generation import answer_from_resources
from app.services.rag.retrieval import retrieve_resources
from app.services.uploads import read_bounded

router = APIRouter(prefix="/resources", tags=["resources"])
ingest_limit = Depends(rate_limit("ingest"))
ai_limit = Depends(rate_limit("ai"))


def _resource(resource: LearningResource) -> ResourceResponse:
    result = ResourceResponse.model_validate(resource)
    return result.model_copy(update={"mode": capability_mode("embedding")})


def _schedule_indexing(db: Session, background_tasks: BackgroundTasks, resource: LearningResource) -> None:
    for job_id in ingestion.pending_index_job_ids(db, resource.id):
        jobs.schedule(background_tasks, "resource_index", job_id)


@router.get("", response_model=list[ResourceResponse])
def list_resources(response: Response, page: Page = Depends(page_params), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[ResourceResponse]:
    resources, total = repository.list_resources(db, user.id, page.limit, page.offset)
    set_total(response, total)
    return [_resource(item) for item in resources]


@router.post("/upload", response_model=ResourceResponse, status_code=201, dependencies=[Depends(require_csrf), ingest_limit])
async def upload_resource(
    background_tasks: BackgroundTasks,
    file: Annotated[UploadFile, File()],
    source_type: Annotated[ResourceSource, Form()],
    title: Annotated[str | None, Form(max_length=240)] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ResourceResponse:
    data = await read_bounded(file, get_settings().resource_upload_max_bytes)
    resource = ingestion.ingest_resource(
        db, user.id, filename=file.filename or "", mime_type=file.content_type or "application/octet-stream",
        source_type=ResourceSourceType(source_type), data=data, title=title,
    )
    _schedule_indexing(db, background_tasks, resource)
    return _resource(resource)


@router.post("/text", response_model=ResourceResponse, status_code=201, dependencies=[Depends(require_csrf), ingest_limit])
def create_text_resource(payload: ResourceTextCreate, background_tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceResponse:
    resource = ingestion.ingest_text_resource(db, user.id, filename=payload.filename, title=payload.title, source_type=ResourceSourceType(payload.source_type), text=payload.text)
    _schedule_indexing(db, background_tasks, resource)
    return _resource(resource)


@router.post("/reindex", response_model=ReindexResponse, status_code=202, dependencies=[Depends(require_csrf), ingest_limit])
def reindex(background_tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ReindexResponse:
    job_ids = ingestion.reindex_resources(db, user.id)
    for job_id in job_ids:
        jobs.schedule(background_tasks, "resource_index", job_id)
    return ReindexResponse(queued=len(job_ids), mode=capability_mode("embedding"))


@router.post("/search", response_model=ResourceSearchResponse, dependencies=[Depends(require_csrf), ai_limit])
def search_resources(payload: ResourceSearchRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceSearchResponse:
    results = retrieve_resources(db, user.id, payload.query, payload.allowed_max_seconds, payload.top_k)
    return ResourceSearchResponse(results=[item.as_response() for item in results], mode=capability_mode("embedding"))


@router.post("/answer", response_model=GroundedAnswerResponse, dependencies=[Depends(require_csrf), ai_limit, Depends(uses_capability("tutor"))])
def answer_route(payload: ResourceSearchRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> GroundedAnswerResponse:
    return answer_from_resources(db, user.id, payload.query, payload.allowed_max_seconds, payload.top_k)


@router.get("/{resource_id}", response_model=ResourceResponse)
def get_resource(resource_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceResponse:
    resource = repository.get_resource(db, user.id, resource_id)
    if resource is None:
        raise NotFound("Resource not found")
    return _resource(resource)


@router.get("/{resource_id}/chunks", response_model=list[ResourceChunkResponse])
def list_chunks(
    resource_id: int,
    response: Response,
    allowed_max_seconds: float | None = Query(default=None, ge=0),
    page: Page = Depends(page_params),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ResourceChunk]:
    if repository.get_resource(db, user.id, resource_id) is None:
        raise NotFound("Resource not found")
    chunks, total = repository.list_resource_chunks(db, user.id, resource_id, allowed_max_seconds, page.limit, page.offset)
    set_total(response, total)
    return chunks


@router.get("/{resource_id}/chunks/{chunk_id}", response_model=ResourceChunkResponse)
def get_chunk(resource_id: int, chunk_id: int, allowed_max_seconds: float | None = Query(default=None, ge=0), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceChunk:
    chunk = repository.get_resource_chunk(db, user.id, resource_id, chunk_id, allowed_max_seconds)
    if chunk is None:
        raise NotFound("Chunk not found")
    return chunk


@router.delete("/{resource_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_resource(resource_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    ingestion.delete_resource(db, user.id, resource_id)
    return Response(status_code=204)
