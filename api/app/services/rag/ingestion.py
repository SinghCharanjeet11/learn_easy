import hashlib
import io
import re
import unicodedata
from pathlib import PurePosixPath

from pypdf import PdfReader
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.resource import LearningResource, ResourceChunk, ResourceSourceType
from app.core.errors import NotFound, PayloadTooLarge, SemanticValidation, UnsupportedMedia
from app.models.resource import ResourceIndexJob
from app.repositories import resources as repository
from app.services.rag.adapters import EmbeddingAdapter, default_embedder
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
        raise SemanticValidation("Filename is invalid")
    return safe


def _decode_text(data: bytes) -> str:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise SemanticValidation("Only UTF-8 text files are supported") from exc
    if not text.strip():
        raise SemanticValidation("The uploaded resource contains no extractable text")
    return text


def _source_chunks(source_type: ResourceSourceType, filename: str, data: bytes) -> list[ChunkDraft]:
    if source_type == ResourceSourceType.PDF:
        try:
            reader = PdfReader(io.BytesIO(data), strict=True)
            pages = [(page_number, page.extract_text() or "") for page_number, page in enumerate(reader.pages, start=1)]
        except Exception as exc:
            raise SemanticValidation("The PDF could not be read") from exc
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
        raise SemanticValidation("No text chunks could be extracted from this resource")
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
        raise UnsupportedMedia("File type is not allowed")
    if normalized_mime not in _MIME_ALLOWLIST:
        raise UnsupportedMedia("File content type is not allowed")
    if extension == ".pdf" and not data.startswith(b"%PDF-"):
        raise UnsupportedMedia("The file is not a PDF document")
    if source_type == ResourceSourceType.PDF and extension != ".pdf":
        raise UnsupportedMedia("PDF resources must use a .pdf file")
    if (extension == ".pdf") != (normalized_mime == "application/pdf"):
        raise UnsupportedMedia("PDF extension and content type must agree")
    if source_type == ResourceSourceType.TRANSCRIPT and extension not in {".vtt", ".srt", ".json", ".txt"}:
        raise UnsupportedMedia("Transcript resources must use VTT, SRT, JSON, or text files")
    if source_type == ResourceSourceType.SLIDES and extension not in {".txt", ".md", ".json"}:
        raise UnsupportedMedia("Slide resources must use text, Markdown, or JSON files")
    if source_type == ResourceSourceType.NOTE and extension not in {".txt", ".md"}:
        raise UnsupportedMedia("Note resources must use text or Markdown files")
    if source_type == ResourceSourceType.CODE and extension not in _CODE_EXTENSIONS:
        raise UnsupportedMedia("Code resources must use an allowed source-code extension")
    max_bytes = get_settings().resource_upload_max_bytes
    if not data:
        raise SemanticValidation("Resource is empty")
    if len(data) > max_bytes:
        raise PayloadTooLarge(f"Resource upload is too large; maximum is {max_bytes} bytes")

    try:
        chunks = _source_chunks(source_type, safe_name, data)
    except ValueError as exc:
        raise SemanticValidation(str(exc)) from exc
    vectorizer = embedder or default_embedder()
    inline = vectorizer.mode == "demo" or len(chunks) <= get_settings().ingest_sync_max_chunks
    resource = LearningResource(
        owner_id=owner_id,
        title=(title or PurePosixPath(safe_name).stem)[:240],
        filename=safe_name,
        mime_type=normalized_mime,
        source_type=source_type.value,
        access_scope="private",
        is_active=True,
        status="ready" if inline else "indexing",
        chunk_count=len(chunks),
        content_hash=hashlib.sha256(data).hexdigest(),
    )
    db.add(resource)
    db.flush()
    vectors = vectorizer.embed_many([chunk.content for chunk in chunks]) if inline else [None] * len(chunks)
    for ordinal, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True)):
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
            embedding=vector,
            embedding_model=vectorizer.model if inline else None,
        ))
    if not inline:
        db.add(ResourceIndexJob(resource_id=resource.id, owner_id=owner_id, embedding_model=vectorizer.model))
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
        raise PayloadTooLarge("Pasted resource text is too large")
    mime_type = "application/json" if filename.casefold().endswith(".json") else "text/plain"
    return ingest_resource(db, owner_id, filename=filename, title=title, mime_type=mime_type, source_type=source_type, data=data, embedder=embedder)


def pending_index_job_ids(db: Session, resource_id: int) -> list[int]:
    from sqlalchemy import select

    return list(db.scalars(select(ResourceIndexJob.id).where(ResourceIndexJob.resource_id == resource_id, ResourceIndexJob.status == "pending")))


def delete_resource(db: Session, owner_id: int, resource_id: int) -> None:
    resource = repository.get_resource(db, owner_id, resource_id)
    if resource is None:
        raise NotFound("Resource not found")
    db.delete(resource)
    db.commit()


def reindex_resources(db: Session, owner_id: int) -> list[int]:
    """Queue re-embedding of every owned resource whose chunks are not on the current embedding model."""
    from sqlalchemy import select

    model = default_embedder().model
    stale_ids = set(db.scalars(
        select(ResourceChunk.resource_id).where(ResourceChunk.owner_id == owner_id, (ResourceChunk.embedding_model.is_(None)) | (ResourceChunk.embedding_model != model))
    ))
    job_ids = []
    for resource_id in sorted(stale_ids):
        resource = repository.get_resource(db, owner_id, resource_id)
        if resource is None or pending_index_job_ids(db, resource_id):
            continue
        resource.status = "indexing"
        job = ResourceIndexJob(resource_id=resource_id, owner_id=owner_id, embedding_model=model)
        db.add(job)
        db.flush()
        job_ids.append(job.id)
    db.commit()
    return job_ids
