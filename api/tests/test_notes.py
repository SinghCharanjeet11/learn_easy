from fastapi.testclient import TestClient


def register(client: TestClient, email: str) -> str:
    response = client.post("/api/v1/auth/register", json={"email": email, "password": "very-secure-pass"})
    assert response.status_code == 201
    return response.json()["csrf_token"]


def test_note_save_versions_and_keeps_raw_revisions(client):
    csrf = register(client, "notes-owner@example.com")
    folder = client.post("/api/v1/folders", json={"name": "Algorithms"}, headers={"X-CSRF-Token": csrf})
    tag = client.post("/api/v1/tags", json={"name": "graphs"}, headers={"X-CSRF-Token": csrf})
    assert folder.status_code == 201
    assert tag.status_code == 201

    created = client.post("/api/v1/notes", json={
        "title": "BFS",
        "content": "Raw notes",
        "folder_id": folder.json()["id"],
        "tag_ids": [tag.json()["id"]],
        "course_id": "cs101",
        "lesson_id": "graphs-2",
        "timestamp_seconds": 82.5,
        "code_location": "graph.py:14",
        "concept_id": "bfs",
        "is_pinned": True,
        "is_favorite": True,
    }, headers={"X-CSRF-Token": csrf})
    assert created.status_code == 201
    note = created.json()
    assert note["version"] == 1
    assert note["is_pinned"] and note["is_favorite"]
    assert note["course_id"] == "cs101"
    assert created.headers["etag"] == '"1"'

    updated = client.patch(f"/api/v1/notes/{note['id']}", json={"content": "Updated raw notes"}, headers={"X-CSRF-Token": csrf, "If-Match": '"1"'})
    assert updated.status_code == 200
    assert updated.json()["version"] == 2
    assert updated.json()["content"] == "Updated raw notes"
    assert updated.headers["etag"] == '"2"'
    assert client.get("/api/v1/notes?q=updated").json()[0]["id"] == note["id"]

    stale = client.patch(f"/api/v1/notes/{note['id']}", json={"content": "Stale overwrite", "base_version": 1}, headers={"X-CSRF-Token": csrf})
    assert stale.status_code == 409
    revisions = client.get(f"/api/v1/notes/{note['id']}/revisions")
    assert [(item["version"], item["source"], item["content"]) for item in revisions.json()] == [
        (2, "raw", "Updated raw notes"), (1, "raw", "Raw notes")
    ]


def test_another_user_cannot_read_update_or_delete_note(client):
    owner_csrf = register(client, "primary-owner@example.com")
    created = client.post("/api/v1/notes", json={"title": "Private", "content": "Only for owner"}, headers={"X-CSRF-Token": owner_csrf})
    note_id = created.json()["id"]

    other_client = TestClient(client.app)
    other_csrf = register(other_client, "different-owner@example.com")
    assert other_client.get(f"/api/v1/notes/{note_id}").status_code == 404
    assert other_client.patch(
        f"/api/v1/notes/{note_id}", json={"content": "Intrusion", "base_version": 1}, headers={"X-CSRF-Token": other_csrf}
    ).status_code == 404
    assert other_client.delete(
        f"/api/v1/notes/{note_id}", headers={"X-CSRF-Token": other_csrf, "If-Match": '"1"'}
    ).status_code == 404
    assert client.get(f"/api/v1/notes/{note_id}").status_code == 200


def test_dashboard_recent_notes_are_owner_scoped_and_return_only_preview(client):
    owner_csrf = register(client, "recent-note-owner@example.com")
    note = client.post("/api/v1/notes", json={"title": "My note", "content": "Private preview text"}, headers={"X-CSRF-Token": owner_csrf})
    assert note.status_code == 201
    recent = client.get("/api/v1/notes/recent")
    assert recent.status_code == 200
    assert recent.json() == [{"id": note.json()["id"], "title": "My note", "preview": "Private preview text", "updated_at": note.json()["updated_at"]}]

    other_client = TestClient(client.app)
    register(other_client, "recent-note-other@example.com")
    assert other_client.get("/api/v1/notes/recent").json() == []
