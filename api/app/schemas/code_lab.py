from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

from app.core.modes import ProviderMode

Value = int | Annotated[str, Field(max_length=200)]


class Operation(BaseModel):
    op_id: str = Field(min_length=1, max_length=40)
    op: Literal["create", "insert", "delete", "traverse", "search", "reverse"]
    source_line: int = Field(ge=1, le=500)
    values: list[Value] | None = Field(default=None, max_length=50)
    value: Value | None = None
    position: int | Literal["head", "tail"] | None = None


class LinkedListRunRequest(BaseModel):
    ops: list[Operation] = Field(min_length=1, max_length=100)


LinkedListEventType = Literal["node_created", "pointer_assigned", "edge_connected", "edge_removed", "node_removed", "value_updated", "traversal_step", "search_found", "search_miss", "error"]


class CodeEvent(BaseModel):
    seq: int
    op_id: str
    source_line: int
    type: LinkedListEventType
    payload: dict[str, Any]


class ListNodeState(BaseModel):
    id: str
    value: Value
    next_id: str | None


class ListState(BaseModel):
    nodes: list[ListNodeState]
    head_id: str | None
    tail_id: str | None
    current_id: str | None = None
    prev_id: str | None = None


class LinkedListRunResponse(BaseModel):
    run_id: int | None = None
    events: list[CodeEvent]
    final_state: ListState
    mode: ProviderMode = "demo"


class StackOperation(BaseModel):
    op_id: str = Field(min_length=1, max_length=40)
    op: Literal["push", "pop", "peek", "is_empty"]
    source_line: int = Field(ge=1, le=500)
    value: Value | None = None


class StackRunRequest(BaseModel):
    ops: list[StackOperation] = Field(min_length=1, max_length=100)


StackEventType = Literal["item_pushed", "item_popped", "peeked", "empty_checked", "pointer_assigned", "error"]


class StackEvent(BaseModel):
    seq: int
    op_id: str
    source_line: int
    type: StackEventType
    payload: dict[str, Any]


class LabItem(BaseModel):
    id: str
    value: Value


class StackState(BaseModel):
    items: list[LabItem]
    top_id: str | None


class StackRunResponse(BaseModel):
    run_id: int | None = None
    events: list[StackEvent]
    final_state: StackState
    mode: ProviderMode = "demo"


class QueueOperation(BaseModel):
    op_id: str = Field(min_length=1, max_length=40)
    op: Literal["enqueue", "dequeue", "peek", "is_empty"]
    source_line: int = Field(ge=1, le=500)
    value: Value | None = None


class QueueRunRequest(BaseModel):
    ops: list[QueueOperation] = Field(min_length=1, max_length=100)


QueueEventType = Literal["item_enqueued", "item_dequeued", "peeked", "empty_checked", "pointer_assigned", "error"]


class QueueEvent(BaseModel):
    seq: int
    op_id: str
    source_line: int
    type: QueueEventType
    payload: dict[str, Any]


class QueueState(BaseModel):
    items: list[LabItem]
    front_id: str | None
    rear_id: str | None


class QueueRunResponse(BaseModel):
    run_id: int | None = None
    events: list[QueueEvent]
    final_state: QueueState
    mode: ProviderMode = "demo"


class LabModuleInfo(BaseModel):
    id: str
    title: str
    description: str
    ops: list[str]
    event_types: list[str]
    max_ops: int
    max_items: int
    max_events: int


class LabRunSummary(BaseModel):
    id: int
    module_id: str
    event_count: int
    has_error: bool
    created_at: datetime


class LabRunDetail(LabRunSummary):
    program: dict[str, Any]
    events: list[dict[str, Any]]
    final_state: dict[str, Any]


class PredictionRequest(BaseModel):
    seq: int = Field(ge=0, le=500)
    predicted_type: str = Field(min_length=1, max_length=40)


class PredictionResult(BaseModel):
    correct: bool
    actual_event: dict[str, Any]
    concept_id: str
    evidence_state: str
    mode: ProviderMode = "demo"
