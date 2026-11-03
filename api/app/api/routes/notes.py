from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.rate_limit import check_route_rate_limit
from app.db.session import get_db
from app.core.config import get_settings
from app.models.ai_notes import NoteAISettings, RefinementJob, TranscriptionJob
from app.models.note import Note, NoteRevision
from app.models.user import User
from app.repositories import notes as repository
from app.schemas.notes import NoteCreate, NoteResponse, NoteRevisionResponse, NoteUpdate, RecentNoteResponse
from app.schemas.note_ai import DiagramRequest, DiagramSuggestion, NoteAISettingsRequest, NoteAISettingsResponse, RefinementJobResponse, RefinementRequest, TranscriptionJobResponse
from app.services import notes as service
from app.services.diagrams import suggest_diagram
from app.services.note_ai import get_ai_settings, run_refinement_job, run_transcription
from sqlalchemy import select
from pathlib import PurePath
import re

router = APIRouter(prefix="/notes", tags=["notes"])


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
        raise HTTPException(status_code=400, detail="If-Match must contain a note version") from exc
    if version < 1:
        raise HTTPException(status_code=400, detail="If-Match must contain a positive note version")
    return version


def set_note_etag(response: Response, note: NoteResponse) -> None:
    response.headers["ETag"] = f'"{note.version}"'


@router.get("", response_model=list[NoteResponse])
def list_notes(
    q: str | None = Query(default=None, max_length=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Note]:
    return repository.list_notes(db, user.id, q)


@router.get("/recent", response_model=list[RecentNoteResponse])
def recent_notes(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[RecentNoteResponse]:
    notes = repository.list_recent_notes(db, user.id)
    return [RecentNoteResponse(id=note.id, title=note.title, preview=note.content[:180], updated_at=note.updated_at) for note in notes]


@router.post("", response_model=NoteResponse, status_code=201, dependencies=[Depends(require_csrf)])
def create_note(payload: NoteCreate, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteResponse:
    note = service.create_note(db, user.id, payload)
    result = NoteResponse.model_validate(note)
    set_note_etag(response, result)
    return result


@router.get("/{note_id}", response_model=NoteResponse)
def get_note(note_id: int, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteResponse:
    note = repository.get_note(db, user.id, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    result = NoteResponse.model_validate(note)
    set_note_etag(response, result)
    return result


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
    note = service.save_note(db, user.id, note_id, payload, parse_if_match(if_match))
    result = NoteResponse.model_validate(note)
    set_note_etag(response, result)
    return result


@router.delete("/{note_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_note(
    note_id: int,
    if_match: str | None = Header(default=None, alias="If-Match"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    service.delete_note(db, user.id, note_id, parse_if_match(if_match))
    return Response(status_code=204)


@router.get("/{note_id}/revisions", response_model=list[NoteRevisionResponse])
def note_revisions(note_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[NoteRevision]:
    if repository.get_note(db, user.id, note_id) is None:
        raise HTTPException(status_code=404, detail="Note not found")
    return repository.list_note_revisions(db, user.id, note_id)


@router.post("/{note_id}/transcriptions", response_model=TranscriptionJobResponse, status_code=202, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
async def create_transcription(
    note_id: int,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TranscriptionJob:
    if repository.get_note(db, user.id, note_id) is None:
        raise HTTPException(status_code=404, detail="Note not found")
    filename = PurePath((file.filename or "recording.webm").replace("\\", "/")).name
    filename = re.sub(r"[^A-Za-z0-9._-]", "_", filename)[:180] or "recording.webm"
    extension = PurePath(filename).suffix.casefold()
    content_type = (file.content_type or "").split(";")[0].casefold()
    allowed = {".webm": {"audio/webm"}, ".wav": {"audio/wav", "audio/x-wav"}, ".mp3": {"audio/mpeg"}, ".m4a": {"audio/mp4", "audio/m4a"}, ".ogg": {"audio/ogg"}}
    if extension not in allowed or content_type not in allowed[extension]:
        raise HTTPException(status_code=415, detail="Unsupported audio type")
    max_bytes = get_settings().transcription_max_bytes
    audio = await file.read(max_bytes + 1)
    if not audio:
        raise HTTPException(status_code=422, detail="Audio file is empty")
    if len(audio) > max_bytes:
        raise HTTPException(status_code=413, detail=f"Audio exceeds {max_bytes} bytes")
    job = TranscriptionJob(note_id=note_id, owner_id=user.id, filename=filename[:180], content_type=content_type, status="pending", mode="live" if get_settings().transcription_api_url and get_settings().transcription_api_key else "demo", audio_data=audio if get_settings().transcription_retain_audio else None)
    db.add(job); db.commit(); db.refresh(job)
    background_tasks.add_task(run_transcription, job.id, audio)
    return job


@router.get("/{note_id}/transcriptions/{job_id}", response_model=TranscriptionJobResponse)
def get_transcription(note_id: int, job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> TranscriptionJob:
    job = db.scalar(select(TranscriptionJob).where(TranscriptionJob.id == job_id, TranscriptionJob.note_id == note_id, TranscriptionJob.owner_id == user.id))
    if job is None:
        raise HTTPException(status_code=404, detail="Transcription job not found")
    return job


@router.post("/{note_id}/refinements", response_model=RefinementJobResponse, status_code=202, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def create_refinement(note_id: int, payload: RefinementRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> RefinementJob:
    note = repository.get_note(db, user.id, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    if note.version != payload.input_version:
        raise HTTPException(status_code=409, detail="Note changed before refinement could start")
    job = RefinementJob(note_id=note.id, owner_id=user.id, input_version=note.version, settings={"level": payload.level}, status="pending", mode="live" if get_settings().refinement_api_url and get_settings().refinement_api_key else "demo")
    db.add(job); db.commit(); db.refresh(job)
    background_tasks.add_task(run_refinement_job, job.id)
    return job


@router.get("/{note_id}/refinements/{job_id}", response_model=RefinementJobResponse)
def get_refinement(note_id: int, job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> RefinementJob:
    job = db.scalar(select(RefinementJob).where(RefinementJob.id == job_id, RefinementJob.note_id == note_id, RefinementJob.owner_id == user.id))
    if job is None:
        raise HTTPException(status_code=404, detail="Refinement job not found")
    return job


@router.get("/settings/ai", response_model=NoteAISettingsResponse)
def read_ai_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteAISettings:
    return get_ai_settings(db, user.id)


@router.put("/settings/ai", response_model=NoteAISettingsResponse, dependencies=[Depends(require_csrf)])
def write_ai_settings(payload: NoteAISettingsRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> NoteAISettings:
    settings = get_ai_settings(db, user.id)
    settings.auto_refine_after_pause = payload.auto_refine_after_pause
    settings.pause_seconds = payload.pause_seconds
    db.commit(); db.refresh(settings)
    return settings


@router.post("/{note_id}/diagram", response_model=DiagramSuggestion, dependencies=[Depends(require_csrf), Depends(check_route_rate_limit)])
def note_diagram(note_id: int, payload: DiagramRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> DiagramSuggestion:
    note = repository.get_note(db, user.id, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    return suggest_diagram(note.content, payload.edited_spec)
