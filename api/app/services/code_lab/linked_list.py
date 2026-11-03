from copy import deepcopy

from app.schemas.code_lab import CodeEvent, LinkedListRunRequest, ListState

MAX_NODES = 50
MAX_EVENTS = 500


def run_linked_list(program: LinkedListRunRequest) -> tuple[list[CodeEvent], ListState]:
    nodes: list[dict] = []
    pointers: dict[str, str | None] = {"head": None, "tail": None, "current": None, "prev": None}
    events: list[CodeEvent] = []

    def emit(op, event_type: str, **payload) -> None:
        if len(events) >= MAX_EVENTS:
            raise ValueError(f"Program exceeds {MAX_EVENTS} events")
        events.append(CodeEvent(seq=len(events), op_id=op.op_id, source_line=op.source_line, type=event_type, payload=payload))

    def link(left: dict | None, right: dict | None, op) -> None:
        if left is not None:
            left["next_id"] = right["id"] if right else None
            if right:
                emit(op, "edge_connected", from_id=left["id"], to_id=right["id"])
            else:
                emit(op, "edge_removed", from_id=left["id"], to_id=None)

    def assign(name: str, node: dict | None, op) -> None:
        pointers[name] = node["id"] if node else None
        emit(op, "pointer_assigned", pointer=name, node_id=pointers[name])

    def create_node(value, op) -> dict:
        if len(nodes) >= MAX_NODES:
            raise ValueError(f"Linked list is limited to {MAX_NODES} nodes")
        node = {"id": f"n{len([e for e in events if e.type == 'node_created'])}", "value": value, "next_id": None}
        nodes.append(node)
        emit(op, "node_created", node_id=node["id"], value=value)
        return node

    def position_index(position, *, inserting=False) -> int:
        if position == "head": return 0
        if position == "tail": return len(nodes) if inserting else len(nodes) - 1
        if isinstance(position, int) and 0 <= position <= len(nodes) - (0 if inserting else 1): return position
        raise ValueError("Position is outside the list bounds")

    active_op = program.ops[0]
    try:
        for op in program.ops:
            active_op = op
            if op.op == "create":
                if nodes: raise ValueError("create is only valid for an empty list")
                if not op.values: raise ValueError("create requires at least one value")
                if len(op.values) > MAX_NODES: raise ValueError(f"Linked list is limited to {MAX_NODES} nodes")
                for value in op.values:
                    node = create_node(value, op)
                    if len(nodes) == 1: assign("head", node, op)
                    if len(nodes) > 1: link(nodes[-2], node, op)
                    assign("tail", node, op)
            elif op.op == "insert":
                if op.value is None: raise ValueError("insert requires value")
                index = position_index(op.position, inserting=True)
                prior_nodes = list(nodes)
                node = create_node(op.value, op)
                successor = prior_nodes[index] if index < len(prior_nodes) else None
                predecessor = prior_nodes[index - 1] if index > 0 else None
                node["next_id"] = successor["id"] if successor else None
                if predecessor: link(predecessor, node, op)
                if successor: emit(op, "edge_connected", from_id=node["id"], to_id=successor["id"])
                nodes.remove(node)
                nodes.insert(index, node)
                if index == 0: assign("head", node, op)
                if index == len(nodes) - 1: assign("tail", node, op)
                elif pointers["tail"] is None: assign("tail", nodes[-1], op)
            elif op.op == "delete":
                if not nodes: raise ValueError("delete requires a non-empty list")
                if op.position is not None: index = position_index(op.position)
                elif op.value is not None:
                    index = next((i for i, node in enumerate(nodes) if node["value"] == op.value), -1)
                    if index < 0: raise ValueError("value not found")
                else: raise ValueError("delete requires value or position")
                removed = nodes[index]
                predecessor = nodes[index - 1] if index else None
                successor = nodes[index + 1] if index + 1 < len(nodes) else None
                if predecessor: link(predecessor, successor, op)
                else: emit(op, "edge_removed", from_id=removed["id"], to_id=successor["id"] if successor else None)
                nodes.pop(index)
                emit(op, "node_removed", node_id=removed["id"])
                if pointers["current"] == removed["id"]: assign("current", None, op)
                if pointers["prev"] == removed["id"]: assign("prev", None, op)
                if index == 0: assign("head", nodes[0] if nodes else None, op)
                if index == len(nodes): assign("tail", nodes[-1] if nodes else None, op)
            elif op.op == "traverse":
                assign("prev", None, op)
                for node in nodes:
                    assign("current", node, op)
                    emit(op, "traversal_step", node_id=node["id"], value=node["value"])
                assign("current", None, op)
            elif op.op == "search":
                found = next((node for node in nodes if node["value"] == op.value), None)
                if found:
                    assign("current", found, op)
                    emit(op, "search_found", node_id=found["id"], value=found["value"])
                else: emit(op, "search_miss", value=op.value)
            elif op.op == "reverse":
                old = list(nodes)
                for node in old:
                    if node["next_id"]:
                        emit(op, "edge_removed", from_id=node["id"], to_id=node["next_id"])
                nodes.reverse()
                for index, node in enumerate(nodes):
                    node["next_id"] = nodes[index + 1]["id"] if index + 1 < len(nodes) else None
                    if node["next_id"]: emit(op, "edge_connected", from_id=node["id"], to_id=node["next_id"])
                assign("head", nodes[0] if nodes else None, op)
                assign("tail", nodes[-1] if nodes else None, op)
            if len(nodes) > MAX_NODES: raise ValueError(f"Linked list is limited to {MAX_NODES} nodes")
    except ValueError as error:
        error_event = CodeEvent(seq=min(len(events), MAX_EVENTS - 1), op_id=active_op.op_id, source_line=active_op.source_line, type="error", payload={"message": str(error)})
        if len(events) >= MAX_EVENTS:
            events[-1] = error_event
        else:
            events.append(error_event)

    state = ListState(nodes=deepcopy(nodes), head_id=pointers["head"], tail_id=pointers["tail"], current_id=pointers["current"], prev_id=pointers["prev"])
    return events, state
