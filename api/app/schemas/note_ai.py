from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


RefinementLevel = Literal["grammar", "organize", "concise", "detailed"]


class RefinementRequest(BaseModel):
    input_version: int = Field(ge=1)
    level: RefinementLevel = "grammar"


class RefinementJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    note_id: int
    input_version: int
    settings: dict
    status: Literal["pending", "running", "completed", "stale", "failed"]
    output: str | None
    error: str | None
    mode: Literal["demo", "live"]
    accepted_at: datetime | None = None
    created_at: datetime


class TranscriptionJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    note_id: int
    status: Literal["pending", "running", "completed", "failed"]
    mode: Literal["demo", "live"]
    transcript: str | None
    error: str | None
    created_at: datetime


class NoteAISettingsRequest(BaseModel):
    auto_refine_after_pause: bool
    pause_seconds: int = Field(default=5, ge=2, le=30)


class NoteAISettingsResponse(NoteAISettingsRequest):
    model_config = ConfigDict(from_attributes=True)
    id: int


DiagramType = Literal["flowchart", "mindmap", "concept_map", "architecture", "process", "timeline", "relationship"]


class DiagramNode(BaseModel):
    id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z][A-Za-z0-9_]*$")
    label: str = Field(min_length=1, max_length=100)


class DiagramEdge(BaseModel):
    id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z][A-Za-z0-9_]*$")
    source: str = Field(min_length=1, max_length=40)
    target: str = Field(min_length=1, max_length=40)
    label: str | None = Field(default=None, max_length=100)


class DiagramSpec(BaseModel):
    type: DiagramType
    nodes: list[DiagramNode] = Field(min_length=2, max_length=30)
    edges: list[DiagramEdge] = Field(min_length=1, max_length=60)

    @model_validator(mode="after")
    def validate_graph(self):
        ids = [item.id for item in [*self.nodes, *self.edges]]
        if len(ids) != len(set(ids)):
            raise ValueError("Diagram node and edge ids must be unique")
        node_ids = {node.id for node in self.nodes}
        if any(edge.source not in node_ids or edge.target not in node_ids for edge in self.edges):
            raise ValueError("Diagram edges must reference existing nodes")
        return self


class DiagramRequest(BaseModel):
    edited_spec: DiagramSpec | None = None


class DiagramSuggestion(BaseModel):
    type: Literal["none", "diagram"]
    reason: str
    spec: DiagramSpec | None = None
    mermaid: str | None = None
    mode: Literal["demo"] = "demo"
