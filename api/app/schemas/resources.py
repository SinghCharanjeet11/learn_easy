from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.modes import ProviderMode

ResourceSource = Literal["note", "transcript", "pdf", "slides", "code"]


class ResourceTextCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    source_type: Literal["note", "transcript", "slides", "code"]
    text: str = Field(min_length=1, max_length=1_000_000)
    filename: str = Field(default="pasted-content.txt", min_length=1, max_length=180)


class ResourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    filename: str
    mime_type: str
    source_type: ResourceSource
    status: Literal["indexing", "ready", "failed"] = "ready"
    chunk_count: int
    created_at: datetime
    mode: ProviderMode = "demo"


class RetrievedChunkResponse(BaseModel):
    chunk_id: int
    resource_id: int
    resource_title: str
    source_type: ResourceSource
    content: str
    page: int | None = None
    slide: int | None = None
    start_ts: float | None = None
    end_ts: float | None = None
    code_path: str | None = None
    line_start: int | None = None
    line_end: int | None = None
    score: float


class ResourceSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    allowed_max_seconds: float | None = Field(default=None, ge=0)
    top_k: int = Field(default=8, ge=1, le=30)


class ResourceSearchResponse(BaseModel):
    results: list[RetrievedChunkResponse]
    mode: ProviderMode = "demo"


class CitationResponse(BaseModel):
    chunk_id: int
    resource_id: int
    resource_title: str
    source_type: ResourceSource
    excerpt: str
    page: int | None = None
    slide: int | None = None
    start_ts: float | None = None
    end_ts: float | None = None
    code_path: str | None = None
    line_start: int | None = None
    line_end: int | None = None


class GroundedClaimResponse(BaseModel):
    text: str
    citations: list[CitationResponse]


class GroundedAnswerResponse(BaseModel):
    answer: str
    claims: list[GroundedClaimResponse]
    insufficient_evidence: bool
    mode: ProviderMode = "demo"
    notice: str | None = None


class ResourceChunkResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resource_id: int
    ordinal: int
    content: str
    source_type: ResourceSource
    page: int | None = None
    slide: int | None = None
    start_ts: float | None = None
    end_ts: float | None = None
    code_path: str | None = None
    line_start: int | None = None
    line_end: int | None = None


class ReindexResponse(BaseModel):
    queued: int
    mode: ProviderMode = "demo"
