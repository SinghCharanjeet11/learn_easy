"""Deterministic queue DSL. No code is executed; operations emit validated events."""
from app.schemas.code_lab import QueueEvent, QueueRunRequest, QueueState

MAX_ITEMS = 50
MAX_EVENTS = 500


def run_queue(program: QueueRunRequest) -> tuple[list[QueueEvent], QueueState]:
    items: list[dict] = []
    events: list[QueueEvent] = []
    created = 0

    def emit(op, event_type: str, **payload) -> None:
        if len(events) >= MAX_EVENTS:
            raise ValueError(f"Program exceeds {MAX_EVENTS} events")
        events.append(QueueEvent(seq=len(events), op_id=op.op_id, source_line=op.source_line, type=event_type, payload=payload))

    def move_pointers(op) -> None:
        emit(op, "pointer_assigned", pointer="front", node_id=items[0]["id"] if items else None)
        emit(op, "pointer_assigned", pointer="rear", node_id=items[-1]["id"] if items else None)

    active = program.ops[0]
    try:
        for op in program.ops:
            active = op
            if op.op == "enqueue":
                if op.value is None:
                    raise ValueError("enqueue requires value")
                if len(items) >= MAX_ITEMS:
                    raise ValueError(f"Queue is limited to {MAX_ITEMS} items")
                item = {"id": f"q{created}", "value": op.value}
                created += 1
                items.append(item)
                emit(op, "item_enqueued", node_id=item["id"], value=item["value"])
                move_pointers(op)
            elif op.op == "dequeue":
                if not items:
                    raise ValueError("dequeue requires a non-empty queue")
                item = items.pop(0)
                emit(op, "item_dequeued", node_id=item["id"], value=item["value"])
                move_pointers(op)
            elif op.op == "peek":
                if not items:
                    raise ValueError("peek requires a non-empty queue")
                emit(op, "peeked", node_id=items[0]["id"], value=items[0]["value"])
            else:
                emit(op, "empty_checked", result=not items)
    except ValueError as error:
        error_event = QueueEvent(seq=min(len(events), MAX_EVENTS - 1), op_id=active.op_id, source_line=active.source_line, type="error", payload={"message": str(error)})
        if len(events) >= MAX_EVENTS:
            events[-1] = error_event
        else:
            events.append(error_event)
    return events, QueueState(items=[dict(item) for item in items], front_id=items[0]["id"] if items else None, rear_id=items[-1]["id"] if items else None)
