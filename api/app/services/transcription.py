import re
from dataclasses import dataclass
from pathlib import PurePath
from typing import Protocol

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import NotFound, PayloadTooLarge, SemanticValidation, UnsupportedMedia
from app.core.modes import capability_mode
from app.models.ai_notes import TranscriptionJob
from app.repositories import notes as notes_repository
from app.services.jobs import register
from app.services.providers.llm import transcribe_audio
from app.services.uploads import read_bounded

ALLOWED_AUDIO = {".webm": {"audio/webm"}, ".wav": {"audio/wav", "audio/x-wav"}, ".mp3": {"audio/mpeg"}, ".m4a": {"audio/mp4", "audio/m4a"}, ".ogg": {"audio/ogg"}}


@dataclass(frozen=True)
class TranscriptionResult:
    transcript: str
    mode: str
    message: str | None = None


class TranscriptionProvider(Protocol):
    mode: str

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> TranscriptionResult: ...


class DemoTranscriptionProvider:
    mode = "demo"

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> TranscriptionResult:
        del audio, filename, content_type
        return TranscriptionResult("", "demo", "Speech-to-text is not set up on this server yet. Configure TRANSCRIPTION_API_URL and TRANSCRIPTION_API_KEY to enable it.")


class WhisperHTTPTranscriptionProvider:
    mode = "live"

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> TranscriptionResult:
        return TranscriptionResult(transcribe_audio(audio, filename, content_type), self.mode)


def transcription_provider() -> TranscriptionProvider:
    return WhisperHTTPTranscriptionProvider() if capability_mode("transcription") == "live" else DemoTranscriptionProvider()


async def create_job(db: Session, owner_id: int, note_id: int, file: UploadFile) -> TranscriptionJob:
    if notes_repository.get_note(db, owner_id, note_id) is None:
        raise NotFound("Note not found")
    filename = PurePath((file.filename or "recording.webm").replace("\\", "/")).name
    filename = re.sub(r"[^A-Za-z0-9._-]", "_", filename)[:180] or "recording.webm"
    extension = PurePath(filename).suffix.casefold()
    content_type = (file.content_type or "").split(";")[0].casefold()
    if extension not in ALLOWED_AUDIO or content_type not in ALLOWED_AUDIO[extension]:
        raise UnsupportedMedia("Unsupported audio type")
    max_bytes = get_settings().transcription_max_bytes
    audio = await read_bounded(file, max_bytes)
    if not audio:
        raise SemanticValidation("Audio file is empty")
    if len(audio) > max_bytes:
        raise PayloadTooLarge(f"Audio exceeds {max_bytes} bytes")
    # Audio is stored only until the job reaches a terminal state, so the worker can process it durably.
    job = TranscriptionJob(note_id=note_id, owner_id=owner_id, filename=filename, content_type=content_type, status="pending", mode=capability_mode("transcription"), audio_data=audio)
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def get_job(db: Session, owner_id: int, note_id: int, job_id: int) -> TranscriptionJob:
    job = db.scalar(select(TranscriptionJob).where(TranscriptionJob.id == job_id, TranscriptionJob.note_id == note_id, TranscriptionJob.owner_id == owner_id))
    if job is None:
        raise NotFound("Transcription job not found")
    return job


@register("transcription")
def handle(db: Session, job: TranscriptionJob) -> None:
    if job.audio_data is None:
        raise ValueError("Audio is no longer available for this job")
    result = transcription_provider().transcribe(job.audio_data, job.filename, job.content_type)
    job.transcript, job.mode, job.error, job.status = result.transcript, result.mode, result.message, "completed"
