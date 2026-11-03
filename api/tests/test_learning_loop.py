import pytest

from app.schemas.code_lab import QueueRunRequest, StackRunRequest
from app.services.code_lab.queue import run_queue
from app.services.code_lab.stack import run_stack
from tests.conftest import seed_concept


def register(client, email="loop@example.com"):
    response = client.post("/api/v1/auth/register", json={"email": email, "password": "very-secure-pass"})
    return {"X-CSRF-Token": response.json()["csrf_token"]}


def op(name, kind, **kwargs):
    return {"op_id": name, "op": kind, "source_line": 1, **kwargs}


def test_demonstrated_concept_is_not_recommended(client):
    """D-05: the first weak evidence used to be recommended forever."""
    seed_concept(client)
    csrf = register(client)
    client.post("/api/v1/learning/evidence", headers=csrf, json={"concept_id": "ll-node-pointer", "kind": "quiz", "response": "nothing relevant"})
    home = client.get("/api/v1/learning/home").json()
    assert [item["concept_id"] for item in home["recommendations"]] == ["ll-node-pointer"]
    client.post("/api/v1/learning/evidence", headers=csrf, json={"concept_id": "ll-node-pointer", "kind": "quiz", "response": "node and pointer"})
    client.post("/api/v1/learning/evidence", headers=csrf, json={"concept_id": "ll-node-pointer", "kind": "teach_back", "response": "Each node has a pointer."})
    home = client.get("/api/v1/learning/home").json()
    assert next(item for item in home["concepts"] if item["id"] == "ll-node-pointer")["state"] == "demonstrated"
    assert home["recommendations"] == []


def test_quiz_uses_assessment_keywords(client):
    """D-06: assessment expected_keywords were ignored."""
    seed_concept(client, concept_id="c-one", keywords=("alpha",))
    from app.models.learning import Assessment

    with client.testing_session_factory() as db:
        assessment = Assessment(concept_id="c-one", kind="quiz", prompt="Explain beta.", expected_keywords=["beta"], rubric={})
        db.add(assessment)
        db.commit()
        assessment_id = assessment.id
    csrf = register(client)
    result = client.post("/api/v1/learning/evidence", headers=csrf, json={"concept_id": "c-one", "kind": "quiz", "response": "beta", "assessment_id": assessment_id})
    assert result.status_code == 200 and result.json()["score"] == 1.0


def test_client_cannot_assert_prediction_scores(client):
    """D-04: is_correct and the prediction kind are no longer accepted on the public evidence endpoint."""
    seed_concept(client)
    csrf = register(client)
    response = client.post("/api/v1/learning/evidence", headers=csrf, json={"concept_id": "ll-node-pointer", "kind": "prediction", "response": "x", "is_correct": True})
    assert response.status_code == 422


def test_prediction_is_server_judged_and_maps_concept_from_operation(client):
    """D-04/D-15: correctness comes from the stored event; the concept comes from the operation."""
    for concept in ("ll-node-pointer", "ll-insertion", "ll-deletion", "ll-reversal", "ll-traversal-complexity"):
        seed_concept(client, concept_id=concept)
    csrf = register(client)
    run = client.post("/api/v1/code-lab/linked-list/run", headers=csrf, json={"ops": [op("c", "create", values=[1]), op("i", "insert", value=2, position="tail")]}).json()
    insert_seq = next(event["seq"] for event in run["events"] if event["op_id"] == "i")
    wrong = client.post(f"/api/v1/code-lab/runs/{run['run_id']}/predictions", headers=csrf, json={"seq": insert_seq, "predicted_type": "node_removed"})
    assert wrong.status_code == 201 and wrong.json()["correct"] is False and wrong.json()["concept_id"] == "ll-insertion"
    right = client.post(f"/api/v1/code-lab/runs/{run['run_id']}/predictions", headers=csrf, json={"seq": 0, "predicted_type": "node_created"})
    assert right.json()["correct"] is True and right.json()["concept_id"] == "ll-node-pointer"
    assert client.post(f"/api/v1/code-lab/runs/{run['run_id']}/predictions", headers=csrf, json={"seq": 0, "predicted_type": "node_created"}).status_code == 409
    assert client.post(f"/api/v1/code-lab/runs/{run['run_id']}/predictions", headers=csrf, json={"seq": 0, "predicted_type": "bogus"}).status_code == 422
    other = register(client, "other-loop@example.com")
    assert client.post(f"/api/v1/code-lab/runs/{run['run_id']}/predictions", headers=other, json={"seq": 1, "predicted_type": "pointer_assigned"}).status_code == 404


def test_runs_are_listed_and_owner_scoped(client):
    csrf = register(client)
    client.post("/api/v1/code-lab/stack/run", headers=csrf, json={"ops": [op("p", "push", value=1)]})
    runs = client.get("/api/v1/code-lab/runs")
    assert runs.headers["x-total-count"] == "1" and runs.json()[0]["module_id"] == "stack"
    assert {item["id"] for item in client.get("/api/v1/code-lab/modules").json()} == {"linked-list", "stack", "queue"}
    register(client, "runs-other@example.com")
    assert client.get("/api/v1/code-lab/runs").json() == []


def test_stack_is_last_in_first_out_with_golden_trace():
    events, state = run_stack(StackRunRequest(ops=[op("a", "push", value=1), op("b", "push", value=2), op("c", "pop"), op("d", "peek"), op("e", "is_empty")]))
    assert [event.type for event in events] == ["item_pushed", "pointer_assigned", "item_pushed", "pointer_assigned", "item_popped", "pointer_assigned", "peeked", "empty_checked"]
    assert events[4].payload["value"] == 2 and [item.value for item in state.items] == [1] and state.top_id == "s0"
    errors, _ = run_stack(StackRunRequest(ops=[op("x", "pop")]))
    assert errors[-1].type == "error" and "non-empty" in errors[-1].payload["message"]


def test_queue_is_first_in_first_out_and_bounded():
    events, state = run_queue(QueueRunRequest(ops=[op("a", "enqueue", value="x"), op("b", "enqueue", value="y"), op("c", "dequeue")]))
    assert next(event for event in events if event.type == "item_dequeued").payload["value"] == "x"
    assert [item.value for item in state.items] == ["y"] and state.front_id == state.rear_id == "q1"
    overflow, _ = run_queue(QueueRunRequest(ops=[op(f"e{i}", "enqueue", value=i) for i in range(51)]))
    assert overflow[-1].type == "error" and "limited" in overflow[-1].payload["message"]
    with pytest.raises(ValueError):
        QueueRunRequest(ops=[op("bad", "eval")])


def test_spatial_answer_scored_by_region_id(client):
    """D-14: identification is judged by comparing region ids."""
    seed_concept(client, concept_id="brain-frontal", domain="neuro", revisit={"type": "region", "path": "/learn/brain", "region_id": "frontal"})
    seed_concept(client, concept_id="brain-occipital", domain="neuro", revisit={"type": "region", "path": "/learn/brain", "region_id": "occipital"})
    csrf = register(client)
    right = client.post("/api/v1/learning/spatial-answers", headers=csrf, json={"target_region_id": "frontal", "chosen_region_id": "frontal"})
    wrong = client.post("/api/v1/learning/spatial-answers", headers=csrf, json={"target_region_id": "frontal", "chosen_region_id": "occipital"})
    assert right.json()["score"] == 1.0 and wrong.json()["score"] == 0.0
    assert client.post("/api/v1/learning/spatial-answers", headers=csrf, json={"target_region_id": "nope", "chosen_region_id": "frontal"}).status_code == 422


def test_interview_domains_and_resume(client):
    """D-13: questions follow the chosen domains; sessions can be reopened by id."""
    seed_concept(client, concept_id="ll-node-pointer", domain="dsa")
    seed_concept(client, concept_id="brain-frontal", domain="neuro")
    csrf = register(client)
    session = client.post("/api/v1/learning/interviews", headers=csrf, json={"target_role": "Neuroscience tutor", "domains": ["neuro"]}).json()
    assert {question["concept_id"] for question in session["questions"]} == {"brain-frontal"}
    assert session["domains"] == ["neuro"]
    resumed = client.get(f"/api/v1/learning/interviews/{session['id']}")
    assert resumed.status_code == 200 and resumed.json()["id"] == session["id"]
    assert client.get("/api/v1/learning/interviews").headers["x-total-count"] == "1"
    assert client.post("/api/v1/learning/interviews", headers=csrf, json={"target_role": "Engineer", "domains": ["astrology"]}).status_code == 422
    register(client, "interview-other@example.com")
    assert client.get(f"/api/v1/learning/interviews/{session['id']}").status_code == 404
