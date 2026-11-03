import hashlib
import io
import re
import unicodedata
from pathlib import PurePosixPath

from pypdf import PdfReader
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.resource import LearningResource, ResourceChunk, ResourceSourceType
from app.services.rag.adapters import DemoHashEmbedder, EmbeddingAdapter
from app.services.rag.chunking import ChunkDraft, chunk_code, chunk_note_text, chunk_pdf_pages, chunk_slides, chunk_transcript, parse_transcript

_CODE_EXTENSIONS = {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".go", ".rs", ".c", ".h", ".cpp", ".hpp", ".cs", ".rb", ".php", ".sql", ".sh", ".html", ".css"}
_SOURCE_EXTENSIONS = {".txt", ".md", ".vtt", ".srt", ".json", ".pdf", *_CODE_EXTENSIONS}
_MIME_ALLOWLIST = {
    "application/octet-stream", "application/pdf", "application/json", "text/json", "text/plain", "text/markdown",
    "text/vtt", "application/x-subrip", "text/x-python", "text/x-java", "text/x-c", "text/x-c++src",
    "text/javascript", "application/javascript", "text/typescript", "text/x-shellscript", "text/html", "text/css",
}
MAX_TEXT_BYTES = 1_000_000


def sanitize_filename(filename: str) -> str:
    basename = PurePosixPath(filename.replace("\\", "/")).name
    normalized = unicodedata.normalize("NFKC", basename)
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", normalized).strip("._")[:180]
    if not safe or safe in {".", ".."}:
        raise ValueError("Filename is invalid")
    return safe


def _decode_text(data: bytes) -> str:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("Only UTF-8 text files are supported") from exc
    if not text.strip():
        raise ValueError("The uploaded resource contains no extractable text")
    return text


def _source_chunks(source_type: ResourceSourceType, filename: str, data: bytes) -> list[ChunkDraft]:
    if source_type == ResourceSourceType.PDF:
        try:
            reader = PdfReader(io.BytesIO(data), strict=True)
            pages = [(page_number, page.extract_text() or "") for page_number, page in enumerate(reader.pages, start=1)]
        except Exception as exc:
            raise ValueError("The PDF could not be read") from exc
        chunks = chunk_pdf_pages(pages)
    else:
        text = _decode_text(data)
        if source_type == ResourceSourceType.TRANSCRIPT:
            chunks = chunk_transcript(parse_transcript(text, filename))
        elif source_type == ResourceSourceType.SLIDES:
            chunks = chunk_slides(text, filename)
        elif source_type == ResourceSourceType.CODE:
            chunks = chunk_code(text, filename)
        else:
            chunks = chunk_note_text(text)
    if not chunks:
        raise ValueError("No text chunks could be extracted from this resource")
    return chunks


def ingest_resource(
    db: Session,
    owner_id: int,
    *,
    filename: str,
    mime_type: str,
    source_type: ResourceSourceType,
    data: bytes,
    title: str | None = None,
    embedder: EmbeddingAdapter | None = None,
) -> LearningResource:
    safe_name = sanitize_filename(filename)
    extension = PurePosixPath(safe_name).suffix.casefold()
    normalized_mime = (mime_type or "application/octet-stream").split(";", 1)[0].strip().casefold()
    if extension not in _SOURCE_EXTENSIONS:
        raise ValueError("File type is not allowed")
    if normalized_mime not in _MIME_ALLOWLIST:
        raise ValueError("File content type is not allowed")
    if source_type == ResourceSourceType.PDF and extension != ".pdf":
        raise ValueError("PDF resources must use a .pdf file")
    if (extension == ".pdf") != (normalized_mime == "application/pdf"):
        raise ValueError("PDF extension and content type must agree")
    if source_type == ResourceSourceType.TRANSCRIPT and extension not in {".vtt", ".srt", ".json", ".txt"}:
        raise ValueError("Transcript resources must use VTT, SRT, JSON, or text files")
    if source_type == ResourceSourceType.SLIDES and extension not in {".txt", ".md", ".json"}:
        raise ValueError("Slide resources must use text, Markdown, or JSON files")
    if source_type == ResourceSourceType.NOTE and extension not in {".txt", ".md"}:
        raise ValueError("Note resources must use text or Markdown files")
    if source_type == ResourceSourceType.CODE and extension not in _CODE_EXTENSIONS:
        raise ValueError("Code resources must use an allowed source-code extension")
    max_bytes = get_settings().resource_upload_max_bytes
    if not data:
        raise ValueError("Resource is empty")
    if len(data) > max_bytes:
        raise ValueError(f"Resource upload is too large; maximum is {max_bytes} bytes")

    chunks = _source_chunks(source_type, safe_name, data)
    vectorizer = embedder or DemoHashEmbedder()
    resource = LearningResource(
        owner_id=owner_id,
        title=(title or PurePosixPath(safe_name).stem)[:240],
        filename=safe_name,
        mime_type=normalized_mime,
        source_type=source_type.value,
        access_scope="private",
        is_active=True,
        chunk_count=len(chunks),
        content_hash=hashlib.sha256(data).hexdigest(),
    )
    db.add(resource)
    db.flush()
    for ordinal, chunk in enumerate(chunks):
        db.add(ResourceChunk(
            resource_id=resource.id,
            owner_id=owner_id,
            ordinal=ordinal,
            content=chunk.content,
            source_type=source_type.value,
            page=chunk.page,
            slide=chunk.slide,
            start_ts=chunk.start_ts,
            end_ts=chunk.end_ts,
            code_path=chunk.code_path,
            line_start=chunk.line_start,
            line_end=chunk.line_end,
            embedding=vectorizer.embed(chunk.content),
        ))
    db.commit()
    db.refresh(resource)
    return resource


def ingest_text_resource(
    db: Session,
    owner_id: int,
    *,
    filename: str,
    title: str,
    source_type: ResourceSourceType,
    text: str,
    embedder: EmbeddingAdapter | None = None,
) -> LearningResource:
    data = text.encode("utf-8")
    if len(data) > min(get_settings().resource_upload_max_bytes, MAX_TEXT_BYTES):
        raise ValueError("Pasted resource text is too large")
    mime_type = "application/json" if filename.casefold().endswith(".json") else "text/plain"
    return ingest_resource(db, owner_id, filename=filename, title=title, mime_type=mime_type, source_type=source_type, data=data, embedder=embedder)
