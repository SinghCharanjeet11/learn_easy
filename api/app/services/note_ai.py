import io
import re
from dataclasses import dataclass
from typing import Protocol

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.ai_notes import NoteAISettings, RefinementJob, TranscriptionJob
from app.models.note import Note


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
        return TranscriptionResult("", "demo", "Demo mode does not transcribe audio. Configure TRANSCRIPTION_API_URL and TRANSCRIPTION_API_KEY to enable transcription.")


class WhisperHTTPTranscriptionProvider:
    mode = "live"

    def __init__(self, endpoint: str, api_key: str):
        self.endpoint, self.api_key = endpoint, api_key

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> TranscriptionResult:
        with httpx.Client(timeout=90) as client:
            response = client.post(self.endpoint, headers={"Authorization": f"Bearer {self.api_key}"}, data={"model": "whisper-1"}, files={"file": (filename, io.BytesIO(audio), content_type)})
            response.raise_for_status()
            payload = response.json()
        transcript = payload.get("text")
        if not isinstance(transcript, str):
            raise ValueError("Transcription provider returned an invalid response")
        return TranscriptionResult(transcript, self.mode)


def transcription_provider() -> TranscriptionProvider:
    settings = get_settings()
    if settings.transcription_api_url and settings.transcription_api_key:
        return WhisperHTTPTranscriptionProvider(settings.transcription_api_url, settings.transcription_api_key)
    return DemoTranscriptionProvider()


def run_transcription(job_id: int, audio: bytes) -> None:
    with SessionLocal() as db:
        job = db.get(TranscriptionJob, job_id)
        if job is None:
            return
        job.status = "running"; db.commit()
        try:
            result = transcription_provider().transcribe(audio, job.filename, job.content_type)
            job.transcript, job.mode, job.error, job.status = result.transcript, result.mode, result.message, "completed"
        except (httpx.HTTPError, ValueError) as error:
            job.status, job.error = "failed", str(error)[:500]
        finally:
            if not get_settings().transcription_retain_audio:
                job.audio_data = None
            db.commit()


_protected_pattern = re.compile(r"```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|'[^'\n]*'|\"[^\"\n]*\"|\b(?:[A-Za-z_][A-Za-z0-9_]*_[A-Za-z0-9_]+|[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*)\b")


@dataclass(frozen=True)
class MaskedText:
    text: str
    spans: dict[str, str]

    def restore_and_verify(self, candidate: str) -> str:
        restored = candidate
        for token, original in self.spans.items():
            if restored.count(token) != 1:
                raise ValueError("Refinement changed protected technical content")
            restored = restored.replace(token, original, 1)
        return restored


def mask_technical_content(text: str) -> MaskedText:
    spans: dict[str, str] = {}
    output: list[str] = []
    cursor = 0
    for match in _protected_pattern.finditer(text):
        token = f"LEARN_EASY_PROTECTED_{len(spans):04d}_TOKEN"
        output.extend((text[cursor:match.start()], token))
        spans[token] = match.group(0)
        cursor = match.end()
    output.append(text[cursor:])
    return MaskedText("".join(output), spans)


class RefinementProvider(Protocol):
    mode: str

    def refine(self, masked_content: str, level: str) -> str: ...


class DemoRefinementProvider:
    mode = "demo"

    def refine(self, masked_content: str, level: str) -> str:
        del level
        return masked_content


class OpenAICompatibleRefinementProvider:
    mode = "live"

    def __init__(self, endpoint: str, api_key: str, model: str):
        self.endpoint, self.api_key, self.model = endpoint, api_key, model

    def refine(self, masked_content: str, level: str) -> str:
        prompt = f"Refine the learner's note at level {level}. Preserve every LEARN_EASY_PROTECTED token exactly once. Return only the note text.\n\n{masked_content}"
        with httpx.Client(timeout=90) as client:
            response = client.post(self.endpoint, headers={"Authorization": f"Bearer {self.api_key}"}, json={"model": self.model, "messages": [{"role": "user", "content": prompt}]})
            response.raise_for_status()
            payload = response.json()
        try:
            result = payload["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise ValueError("Refinement provider returned an invalid response") from error
        if not isinstance(result, str):
            raise ValueError("Refinement provider returned an invalid response")
        return result


def refinement_provider() -> RefinementProvider:
    settings = get_settings()
    if settings.refinement_api_url and settings.refinement_api_key:
        return OpenAICompatibleRefinementProvider(settings.refinement_api_url, settings.refinement_api_key, settings.refinement_model)
    return DemoRefinementProvider()


def run_refinement_job(job_id: int) -> None:
    with SessionLocal() as db:
        job = db.get(RefinementJob, job_id)
        if job is None:
            return
        note = db.scalar(select(Note).where(Note.id == job.note_id, Note.owner_id == job.owner_id))
        if note is None:
            job.status = "failed"; job.error = "Note not found"; db.commit(); return
        if note.version != job.input_version:
            job.status = "stale"; db.commit(); return
        content, version = note.content, note.version
        job.status = "running"; db.commit()
        try:
            masked = mask_technical_content(content)
            provider = refinement_provider()
            candidate = provider.refine(masked.text, job.settings["level"])
            restored = masked.restore_and_verify(candidate)
            current = db.scalar(select(Note).where(Note.id == job.note_id, Note.owner_id == job.owner_id).with_for_update())
            if current is None or current.version != version:
                job.status = "stale"; job.output = None
            else:
                job.status = "completed"; job.output = restored
                job.mode = provider.mode
        except (httpx.HTTPError, ValueError) as error:
            job.status = "failed"; job.error = str(error)[:500]; job.output = None
        db.commit()


def get_ai_settings(db: Session, owner_id: int) -> NoteAISettings:
    settings = db.scalar(select(NoteAISettings).where(NoteAISettings.owner_id == owner_id))
    if settings is None:
        settings = NoteAISettings(owner_id=owner_id)
        db.add(settings); db.commit(); db.refresh(settings)
    return settings
