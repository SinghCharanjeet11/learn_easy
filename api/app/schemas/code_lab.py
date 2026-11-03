from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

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


class CodeEvent(BaseModel):
    seq: int
    op_id: str
    source_line: int
    type: Literal["node_created", "pointer_assigned", "edge_connected", "edge_removed", "node_removed", "value_updated", "traversal_step", "search_found", "search_miss", "error"]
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
    events: list[CodeEvent]
    final_state: ListState
    mode: Literal["demo"] = "demo"
