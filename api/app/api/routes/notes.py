from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.api.pagination import Page, page_params, set_total
from app.core.errors import BadRequest
from app.core.modes import uses_capability
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.ai_notes import NoteAISettings, RefinementJob, TranscriptionJob
from app.models.note import NoteRevision
from app.models.user import User
from app.repositories import notes as repository
from app.schemas.note_ai import DiagramRequest, DiagramSuggestion, NoteAISettingsRequest, NoteAISettingsResponse, RefinementJobResponse, RefinementRequest, TranscriptionJobResponse
from app.schemas.notes import AcceptRefinementRequest, NoteCreate, NoteResponse, NoteRevisionResponse, NoteUpdate, PolishedUpdate, RecentNoteResponse
from app.services import jobs, notes as service, refinement, revisions, transcription
from app.services.diagrams import suggest_diagram

router = APIRouter(prefix="/notes", tags=["notes"])
ai_limit = Depends(rate_limit("ai"))


def parse_if_match(value: str | None) -> int | None:
    if value is None:
        return None
    normalized = value.strip()
    if normalized.startswith("W/"):
        normalized = normalized[2:]
    normalized = normalized.strip('"')
    try:
        version = int(normalized)
    except ValueError as exc:
        raise BadRequest("If-Match must contain a note version") from exc
    if version < 1:
        raise BadRequest("If-Match must contain a positive note version")
    return version


def _note(response: Response, note) -> NoteResponse:
    result = NoteResponse.model_validate(note)
    response.headers["ETag"] = f'"{result.version}"'
    return result


@router.get("", response_model=list[NoteResponse])
def list_notes(
    response: Response,
    q: str | None = Query(default=None, max_length=200),
    folder_id: int | None = None,
    tag_id: int | None = None,
    pinned: bool | None = None,
    page: Page = Depends(page_params),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list:
    notes, total = repository.list_notes(db, user.id, q, folder_id=folder_id, tag_id=tag_id, pinned=pinned, limit=page.limit, offset=page.offset)
    set_total(response, total)
    return notes


@router.get("/recent", response_model=list[RecentNoteResponse])
def recent_notes(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[RecentNoteResponse]:
    return [RecentNoteResponse(id=note.id, title=note.title, preview=note.content[:180], updated_at=note.updated_at) for note in repository.list_recent_notes(db, user.id)]


@router.get("/settings/ai", response_model=NoteAISettingsResponse)
def read_ai_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteAISettings:
    return refinement.get_ai_settings(db, user.id)


@router.put("/settings/ai", response_model=NoteAISettingsResponse, dependencies=[Depends(require_csrf)])
def write_ai_settings(payload: NoteAISettingsRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteAISettings:
    return refinement.update_ai_settings(db, user.id, payload.auto_refine_after_pause, payload.pause_seconds)


@router.post("", response_model=NoteResponse, status_code=201, dependencies=[Depends(require_csrf)])
def create_note(payload: NoteCreate, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteResponse:
    return _note(response, service.create_note(db, user.id, payload))


@router.get("/{note_id}", response_model=NoteResponse)
def get_note(note_id: int, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteResponse:
    return _note(response, service.require_note(db, user.id, note_id))


@router.patch("/{note_id}", response_model=NoteResponse, dependencies=[Depends(require_csrf)])
@router.put("/{note_id}", response_model=NoteResponse, dependencies=[Depends(require_csrf)])
def save_note(
    note_id: int,
    payload: NoteUpdate,
    response: Response,
    if_match: str | None = Header(default=None, alias="If-Match"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NoteResponse:
    return _note(response, service.save_note(db, user.id, note_id, payload, parse_if_match(if_match)))


@router.put("/{note_id}/polished", response_model=NoteResponse, dependencies=[Depends(require_csrf)])
def save_polished(
    note_id: int,
    payload: PolishedUpdate,
    response: Response,
    if_match: str | None = Header(default=None, alias="If-Match"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NoteResponse:
    return _note(response, service.save_polished(db, user.id, note_id, payload.polished_content, parse_if_match(if_match)))


@router.delete("/{note_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_note(note_id: int, if_match: str | None = Header(default=None, alias="If-Match"), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    service.delete_note(db, user.id, note_id, parse_if_match(if_match))
    return Response(status_code=204)


@router.get("/{note_id}/revisions", response_model=list[NoteRevisionResponse])
def note_revisions(
    note_id: int,
    response: Response,
    source: Literal["raw", "ai", "user"] | None = None,
    page: Page = Depends(page_params),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[NoteRevision]:
    service.require_note(db, user.id, note_id)
    items, total = repository.list_note_revisions(db, user.id, note_id, source=source, limit=page.limit, offset=page.offset)
    set_total(response, total)
    return items


@router.post("/{note_id}/revisions/{version}/restore", response_model=NoteResponse, dependencies=[Depends(require_csrf)])
def restore_revision(
    note_id: int,
    version: int,
    response: Response,
    if_match: str | None = Header(default=None, alias="If-Match"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NoteResponse:
    expected = service.resolve_expected_version(parse_if_match(if_match), None)
    return _note(response, revisions.restore(db, user.id, note_id, version, expected))


@router.post("/{note_id}/transcriptions", response_model=TranscriptionJobResponse, status_code=202, dependencies=[Depends(require_csrf), ai_limit, Depends(uses_capability("transcription"))])
async def create_transcription(note_id: int, background_tasks: BackgroundTasks, file: UploadFile = File(), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TranscriptionJob:
    job = await transcription.create_job(db, user.id, note_id, file)
    jobs.schedule(background_tasks, "transcription", job.id)
    return job


@router.get("/{note_id}/transcriptions/{job_id}", response_model=TranscriptionJobResponse)
def get_transcription(note_id: int, job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TranscriptionJob:
    return transcription.get_job(db, user.id, note_id, job_id)


@router.post("/{note_id}/refinements", response_model=RefinementJobResponse, status_code=202, dependencies=[Depends(require_csrf), ai_limit, Depends(uses_capability("refinement"))])
def create_refinement(note_id: int, payload: RefinementRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> RefinementJob:
    job = refinement.create_job(db, user.id, note_id, payload.input_version, payload.level)
    jobs.schedule(background_tasks, "refinement", job.id)
    return job


@router.get("/{note_id}/refinements/{job_id}", response_model=RefinementJobResponse)
def get_refinement(note_id: int, job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> RefinementJob:
    return refinement.get_job(db, user.id, note_id, job_id)


@router.post("/{note_id}/refinements/{job_id}/accept", response_model=NoteResponse, dependencies=[Depends(require_csrf)])
def accept_refinement(note_id: int, job_id: int, payload: AcceptRefinementRequest, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteResponse:
    return _note(response, refinement.accept(db, user.id, note_id, job_id, payload.edited_output))


@router.post("/{note_id}/diagram", response_model=DiagramSuggestion, dependencies=[Depends(require_csrf), ai_limit])
def note_diagram(note_id: int, payload: DiagramRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> DiagramSuggestion:
    return suggest_diagram(service.require_note(db, user.id, note_id).content, payload.edited_spec)
