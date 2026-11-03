import pytest
from pydantic import ValidationError

from app.core.config import get_settings
from app.schemas.code_lab import LinkedListRunRequest
from app.services.code_lab.linked_list import MAX_EVENTS, MAX_NODES, run_linked_list


def op(name, **kwargs):
    return {"op_id": name, "source_line": 1, **kwargs}


def run(*ops):
    return run_linked_list(LinkedListRunRequest(ops=list(ops)))


def test_golden_create_insert_delete_traverse_search_reverse_trace():
    events, final = run(
        op("create", op="create", values=[1, 2, 3]),
        op("insert", op="insert", value=8, position=1),
        op("traverse", op="traverse"),
        op("search", op="search", value=2),
        op("miss", op="search", value=99),
        op("delete", op="delete", position=1),
        op("reverse", op="reverse"),
    )
    types = [event.type for event in events]
    assert types[:8] == ["node_created", "pointer_assigned", "pointer_assigned", "node_created", "edge_connected", "pointer_assigned", "node_created", "edge_connected"]
    assert "traversal_step" in types and "search_found" in types and "search_miss" in types
    assert "node_removed" in types and "edge_removed" in types
    assert [node.value for node in final.nodes] == [3, 2, 1]
    assert final.head_id == "n2" and final.tail_id == "n0"
    assert [event.seq for event in events] == list(range(len(events)))


@pytest.mark.parametrize(("values", "delete", "expected"), [
    ([], {"op": "delete", "position": 0}, "delete requires a non-empty list"),
    ([7], {"op": "delete", "value": 7}, None),
    ([1, 2, 3], {"op": "delete", "position": "head"}, None),
    ([1, 2, 3], {"op": "delete", "position": "tail"}, None),
    ([1, 2], {"op": "delete", "value": 44}, "value not found"),
])
def test_delete_edge_cases(values, delete, expected):
    operations = []
    if values: operations.append(op("create", op="create", values=values))
    operations.append(op("delete", **delete))
    events, state = run(*operations)
    if expected:
        assert events[-1].type == "error" and events[-1].payload["message"] == expected
    else:
        assert not any(node.value == 7 for node in state.nodes) if delete.get("value") == 7 else True
        assert state.head_id == (state.nodes[0].id if state.nodes else None)
        assert state.tail_id == (state.nodes[-1].id if state.nodes else None)


@pytest.mark.parametrize("values", [[5], [1, 2], [1, 2, 3, 4]])
def test_reverse_one_two_and_many_nodes(values):
    events, state = run(op("create", op="create", values=values), op("reverse", op="reverse"))
    assert [node.value for node in state.nodes] == list(reversed(values))
    assert state.head_id == state.nodes[0].id and state.tail_id == state.nodes[-1].id
    assert all(node.next_id == state.nodes[index + 1].id for index, node in enumerate(state.nodes[:-1]))
    assert events[-2].type == "pointer_assigned" and events[-1].type == "pointer_assigned"


def test_empty_traverse_and_invalid_program():
    events, state = run(op("traverse", op="traverse"))
    assert len(state.nodes) == 0 and any(event.type == "traversal_step" for event in events) is False
    with pytest.raises(ValidationError):
        LinkedListRunRequest(ops=[{"op_id": "bad", "op": "eval", "source_line": 1}])


def test_node_and_event_limits_are_enforced():
    with pytest.raises(ValidationError):
        LinkedListRunRequest(ops=[op("create", op="create", values=list(range(MAX_NODES + 1)))])
    overflow, _ = run(op("create", op="create", values=list(range(MAX_NODES))), op("insert", op="insert", value=99, position="tail"))
    assert overflow[-1].type == "error" and "limited" in overflow[-1].payload["message"]
    traversals = [op("create", op="create", values=list(range(MAX_NODES)))] + [op(f"traverse-{i}", op="traverse") for i in range(10)]
    events, _ = run(*traversals)
    assert len(events) <= MAX_EVENTS and events[-1].type == "error"


def test_endpoint_requires_auth_and_returns_demo_events(client):
    body = {"ops": [op("create", op="create", values=[1, 2])]}
    assert client.post("/api/v1/code-lab/linked-list/run", json=body).status_code == 401
    registration = client.post("/api/v1/auth/register", json={"email": "code@example.com", "password": "a-strong-password"})
    response = client.post("/api/v1/code-lab/linked-list/run", json=body, headers={"X-CSRF-Token": registration.json()["csrf_token"]})
    assert response.status_code == 200
    assert response.json()["mode"] == "demo"
    assert response.json()["events"][0]["type"] == "node_created"
    assert isinstance(response.json()["run_id"], int)
    limit, _window = get_settings().rate_limit("lab")
    for _ in range(limit - 1):
        assert client.post("/api/v1/code-lab/linked-list/run", json=body, headers={"X-CSRF-Token": registration.json()["csrf_token"]}).status_code == 200
    limited = client.post("/api/v1/code-lab/linked-list/run", json=body, headers={"X-CSRF-Token": registration.json()["csrf_token"]})
    assert limited.status_code == 429 and int(limited.headers["retry-after"]) >= 1
