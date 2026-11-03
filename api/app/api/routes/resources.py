from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.rate_limit import check_route_rate_limit
from app.core.config import get_settings
from app.db.session import get_db
from app.models.resource import LearningResource, ResourceSourceType
from app.models.user import User
from app.repositories import resources as repository
from app.schemas.resources import (
    GroundedAnswerResponse,
    ResourceResponse,
    ResourceSearchRequest,
    ResourceSearchResponse,
    ResourceSource,
    ResourceTextCreate,
)
from app.services.rag.generation import answer_from_resources
from app.services.rag.ingestion import ingest_resource, ingest_text_resource
from app.services.rag.retrieval import retrieve_resources

router = APIRouter(prefix="/resources", tags=["resources"])


def _source_type(value: str) -> ResourceSourceType:
    try:
        return ResourceSourceType(value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Unsupported resource source type") from exc


def _handle_ingestion_error(error: ValueError) -> HTTPException:
    message = str(error)
    return HTTPException(status_code=413 if "too large" in message.casefold() else 422, detail=message)


@router.get("", response_model=list[ResourceResponse])
def list_resources(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[LearningResource]:
    return repository.list_resources(db, user.id)


@router.get("/{resource_id}", response_model=ResourceResponse)
def get_resource(resource_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> LearningResource:
    resource = repository.get_resource(db, user.id, resource_id)
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found")
    return resource


@router.post("/upload", response_model=ResourceResponse, status_code=201, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
async def upload_resource(
    file: Annotated[UploadFile, File()],
    source_type: Annotated[ResourceSource, Form()],
    title: Annotated[str | None, Form(max_length=240)] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ResourceResponse:
    filename = file.filename or ""
    max_bytes = get_settings().resource_upload_max_bytes
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail=f"Resource upload exceeds {max_bytes} bytes")
    try:
        resource = ingest_resource(
            db,
            user.id,
            filename=filename,
            mime_type=file.content_type or "application/octet-stream",
            source_type=_source_type(source_type),
            data=data,
            title=title,
        )
    except ValueError as exc:
        raise _handle_ingestion_error(exc) from exc
    return resource


@router.post("/text", response_model=ResourceResponse, status_code=201, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def create_text_resource(payload: ResourceTextCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceResponse:
    try:
        return ingest_text_resource(
            db,
            user.id,
            filename=payload.filename,
            title=payload.title,
            source_type=_source_type(payload.source_type),
            text=payload.text,
        )
    except ValueError as exc:
        raise _handle_ingestion_error(exc) from exc


@router.delete("/{resource_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_resource(resource_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    resource = repository.get_resource(db, user.id, resource_id)
    if resource is None:
        raise HTTPException(status_code=404, detail="Resource not found")
    db.delete(resource)
    db.commit()
    return Response(status_code=204)


@router.post("/search", response_model=ResourceSearchResponse, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def search_resources(payload: ResourceSearchRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ResourceSearchResponse:
    results = retrieve_resources(db, user.id, payload.query, payload.allowed_max_seconds, payload.top_k)
    return ResourceSearchResponse(results=[item.as_response() for item in results])


@router.post("/answer", response_model=GroundedAnswerResponse, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def answer_from_resources_route(payload: ResourceSearchRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> GroundedAnswerResponse:
    return answer_from_resources(db, user.id, payload.query, payload.allowed_max_seconds, payload.top_k)
