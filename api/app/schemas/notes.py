from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from typing import Annotated

ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
TagName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


class FolderCreate(BaseModel):
    name: ShortName


class FolderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime


class TagCreate(BaseModel):
    name: TagName


class TagResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime


class NoteCreate(BaseModel):
    title: str = Field(default="Untitled note", min_length=1, max_length=240)
    content: str = Field(default="", max_length=200_000)
    folder_id: int | None = None
    tag_ids: list[int] = Field(default_factory=list, max_length=50)
    is_pinned: bool = False
    is_favorite: bool = False
    course_id: str | None = Field(default=None, max_length=120)
    lesson_id: str | None = Field(default=None, max_length=120)
    timestamp_seconds: float | None = Field(default=None, ge=0)
    code_location: str | None = Field(default=None, max_length=500)
    concept_id: str | None = Field(default=None, max_length=120)


class NoteUpdate(BaseModel):
    base_version: int | None = Field(default=None, ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=240)
    content: str | None = Field(default=None, max_length=200_000)
    folder_id: int | None = None
    tag_ids: list[int] | None = Field(default=None, max_length=50)
    is_pinned: bool | None = None
    is_favorite: bool | None = None
    course_id: str | None = Field(default=None, max_length=120)
    lesson_id: str | None = Field(default=None, max_length=120)
    timestamp_seconds: float | None = Field(default=None, ge=0)
    code_location: str | None = Field(default=None, max_length=500)
    concept_id: str | None = Field(default=None, max_length=120)


class NoteResponse(BaseModel):
    id: int
    title: str
    content: str
    polished_content: str | None
    version: int
    is_pinned: bool
    is_favorite: bool
    folder_id: int | None
    tags: list[TagResponse]
    course_id: str | None
    lesson_id: str | None
    timestamp_seconds: float | None
    code_location: str | None
    concept_id: str | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RecentNoteResponse(BaseModel):
    id: int
    title: str
    preview: str
    updated_at: datetime


class NoteRevisionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    version: int
    source: Literal["raw", "ai", "user"]
    title: str
    content: str
    created_at: datetime


class PolishedUpdate(BaseModel):
    polished_content: str = Field(max_length=200_000)


class AcceptRefinementRequest(BaseModel):
    edited_output: str | None = Field(default=None, max_length=200_000)
