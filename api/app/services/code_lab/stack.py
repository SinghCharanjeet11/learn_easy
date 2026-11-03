"""Deterministic stack DSL. No code is executed; operations emit validated events."""
from app.schemas.code_lab import StackEvent, StackRunRequest, StackState

MAX_ITEMS = 50
MAX_EVENTS = 500


def run_stack(program: StackRunRequest) -> tuple[list[StackEvent], StackState]:
    items: list[dict] = []
    events: list[StackEvent] = []
    created = 0

    def emit(op, event_type: str, **payload) -> None:
        if len(events) >= MAX_EVENTS:
            raise ValueError(f"Program exceeds {MAX_EVENTS} events")
        events.append(StackEvent(seq=len(events), op_id=op.op_id, source_line=op.source_line, type=event_type, payload=payload))

    def move_top(op) -> None:
        emit(op, "pointer_assigned", pointer="top", node_id=items[-1]["id"] if items else None)

    active = program.ops[0]
    try:
        for op in program.ops:
            active = op
            if op.op == "push":
                if op.value is None:
                    raise ValueError("push requires value")
                if len(items) >= MAX_ITEMS:
                    raise ValueError(f"Stack is limited to {MAX_ITEMS} items")
                item = {"id": f"s{created}", "value": op.value}
                created += 1
                items.append(item)
                emit(op, "item_pushed", node_id=item["id"], value=item["value"])
                move_top(op)
            elif op.op == "pop":
                if not items:
                    raise ValueError("pop requires a non-empty stack")
                item = items.pop()
                emit(op, "item_popped", node_id=item["id"], value=item["value"])
                move_top(op)
            elif op.op == "peek":
                if not items:
                    raise ValueError("peek requires a non-empty stack")
                emit(op, "peeked", node_id=items[-1]["id"], value=items[-1]["value"])
            else:
                emit(op, "empty_checked", result=not items)
    except ValueError as error:
        error_event = StackEvent(seq=min(len(events), MAX_EVENTS - 1), op_id=active.op_id, source_line=active.source_line, type="error", payload={"message": str(error)})
        if len(events) >= MAX_EVENTS:
            events[-1] = error_event
        else:
            events.append(error_event)
    return events, StackState(items=[dict(item) for item in items], top_id=items[-1]["id"] if items else None)
