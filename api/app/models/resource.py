import json
from datetime import datetime, timezone
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, func, literal_column
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator, UserDefinedType

from app.core.config import get_settings
from app.db.base import Base


class ResourceSourceType(StrEnum):
    NOTE = "note"
    TRANSCRIPT = "transcript"
    PDF = "pdf"
    SLIDES = "slides"
    CODE = "code"


class _PgVector(UserDefinedType):
    cache_ok = True

    def __init__(self, dimensions: int):
        self.dimensions = dimensions

    def get_col_spec(self, **_kw) -> str:
        return f"vector({self.dimensions})"


class EmbeddingVector(TypeDecorator):
    """pgvector `vector(n)` on PostgreSQL; JSON elsewhere (tests and local SQLite)."""

    impl = JSON
    cache_ok = True

    def __init__(self, dimensions: int):
        super().__init__()
        self.dimensions = dimensions

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(_PgVector(self.dimensions))
        return dialect.type_descriptor(JSON())

    def process_bind_param(self, value, dialect):
        if value is None or dialect.name != "postgresql":
            return value
        return "[" + ",".join(repr(float(item)) for item in value) + "]"

    def process_result_value(self, value, dialect):
        if value is None or dialect.name != "postgresql":
            return value
        return [float(item) for item in json.loads(value)] if isinstance(value, str) else list(value)


class LearningResource(Base):
    __tablename__ = "learning_resources"
    __table_args__ = (
        CheckConstraint("source_type IN ('note', 'transcript', 'pdf', 'slides', 'code')", name="ck_learning_resources_source_type"),
        CheckConstraint("access_scope IN ('private', 'shared')", name="ck_learning_resources_access_scope"),
        CheckConstraint("status IN ('indexing', 'ready', 'failed')", name="ck_learning_resources_status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(240))
    filename: Mapped[str] = mapped_column(String(180))
    mime_type: Mapped[str] = mapped_column(String(120))
    source_type: Mapped[str] = mapped_column(String(16), nullable=False)
    access_scope: Mapped[str] = mapped_column(String(16), default="private", nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="ready", server_default="ready", nullable=False)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    chunks: Mapped[list["ResourceChunk"]] = relationship(back_populates="resource", cascade="all, delete-orphan", order_by="ResourceChunk.ordinal")


class ResourceChunk(Base):
    __tablename__ = "resource_chunks"
    __table_args__ = (
        CheckConstraint("end_ts IS NULL OR start_ts IS NULL OR end_ts >= start_ts", name="ck_resource_chunks_time_range"),
        CheckConstraint("page IS NULL OR page >= 1", name="ck_resource_chunks_page_positive"),
        CheckConstraint("slide IS NULL OR slide >= 1", name="ck_resource_chunks_slide_positive"),
        CheckConstraint("line_start IS NULL OR line_start >= 1", name="ck_resource_chunks_line_start_positive"),
        CheckConstraint("line_end IS NULL OR line_start IS NULL OR line_end >= line_start", name="ck_resource_chunks_line_range"),
        UniqueConstraint("resource_id", "ordinal", name="uq_resource_chunks_resource_ordinal"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("learning_resources.id", ondelete="CASCADE"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source_type: Mapped[str] = mapped_column(String(16), nullable=False)
    page: Mapped[int | None] = mapped_column(Integer, nullable=True)
    slide: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_ts: Mapped[float | None] = mapped_column(Float, nullable=True)
    end_ts: Mapped[float | None] = mapped_column(Float, nullable=True)
    code_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    line_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    line_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(EmbeddingVector(get_settings().embedding_dimensions), nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    resource: Mapped[LearningResource] = relationship(back_populates="chunks")


class ResourceIndexJob(Base):
    """Embeds a resource's chunks in the worker when ingestion is too large to embed inline."""

    __tablename__ = "resource_index_jobs"
    __table_args__ = (Index("ix_resource_index_jobs_status_available", "status", "available_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("learning_resources.id", ondelete="CASCADE"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    embedding_model: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3, server_default="3", nullable=False)
    available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


Index(
    "ix_resource_chunks_search",
    func.to_tsvector(literal_column("'simple'::regconfig"), ResourceChunk.content),
    postgresql_using="gin",
).ddl_if(dialect="postgresql")
