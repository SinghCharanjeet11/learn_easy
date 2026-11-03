from app.services.refinement import mask_technical_content


def register(client, email="revisions@example.com"):
    response = client.post("/api/v1/auth/register", json={"email": email, "password": "very-secure-pass"})
    return {"X-CSRF-Token": response.json()["csrf_token"]}


def create(client, csrf, **body):
    response = client.post("/api/v1/notes", json={"title": "Pointers", "content": "A node stores a next pointer.", **body}, headers=csrf)
    assert response.status_code == 201
    return response.json()


def revisions(client, note_id, source=None):
    return client.get(f"/api/v1/notes/{note_id}/revisions" + (f"?source={source}" if source else "")).json()


def test_metadata_change_bumps_version_without_revision(client):
    """D-07: pin/favorite/folder changes used to write raw revisions."""
    csrf = register(client)
    note = create(client, csrf)
    pinned = client.patch(f"/api/v1/notes/{note['id']}", json={"is_pinned": True}, headers={**csrf, "If-Match": '"1"'})
    assert pinned.status_code == 200 and pinned.json()["version"] == 2
    assert [item["version"] for item in revisions(client, note["id"])] == [1]
    edited = client.patch(f"/api/v1/notes/{note['id']}", json={"content": "Edited raw"}, headers={**csrf, "If-Match": '"2"'})
    assert edited.json()["version"] == 3
    assert [(item["version"], item["source"]) for item in revisions(client, note["id"])] == [(3, "raw"), (1, "raw")]


def test_polished_content_is_not_writable_through_generic_writes(client):
    """D-08: polished text may only change through the polished or accept endpoints."""
    csrf = register(client)
    forged = client.post("/api/v1/notes", json={"title": "x", "polished_content": "forged"}, headers=csrf)
    assert forged.status_code == 201 and forged.json()["polished_content"] is None
    note = create(client, csrf)
    client.patch(f"/api/v1/notes/{note['id']}", json={"polished_content": "forged"}, headers={**csrf, "If-Match": '"1"'})
    assert client.get(f"/api/v1/notes/{note['id']}").json()["polished_content"] is None


def test_polished_edit_creates_user_revision_and_keeps_raw(client):
    csrf = register(client)
    note = create(client, csrf)
    saved = client.put(f"/api/v1/notes/{note['id']}/polished", json={"polished_content": "Nodes link via next pointers."}, headers={**csrf, "If-Match": '"1"'})
    assert saved.status_code == 200
    body = saved.json()
    assert body["content"] == note["content"] and body["polished_content"] == "Nodes link via next pointers." and body["version"] == 2
    assert revisions(client, note["id"], "user")[0]["content"] == "Nodes link via next pointers."
    assert client.put(f"/api/v1/notes/{note['id']}/polished", json={"polished_content": "x"}, headers=csrf).status_code == 428


def test_accept_refinement_requires_current_version_and_records_ai_revision(client):
    csrf = register(client)
    note = create(client, csrf)
    job = client.post(f"/api/v1/notes/{note['id']}/refinements", json={"input_version": 1, "level": "grammar"}, headers=csrf).json()
    polled = client.get(f"/api/v1/notes/{note['id']}/refinements/{job['id']}").json()
    assert polled["status"] == "completed"
    accepted = client.post(f"/api/v1/notes/{note['id']}/refinements/{job['id']}/accept", json={}, headers=csrf)
    assert accepted.status_code == 200
    assert accepted.json()["polished_content"] == note["content"] and accepted.json()["content"] == note["content"]
    assert revisions(client, note["id"], "ai")[0]["version"] == 2
    again = client.post(f"/api/v1/notes/{note['id']}/refinements/{job['id']}/accept", json={}, headers=csrf)
    assert again.status_code == 409 and again.json()["error"]["code"] == "stale_job"

    second = client.post(f"/api/v1/notes/{note['id']}/refinements", json={"input_version": 2, "level": "concise"}, headers=csrf).json()
    client.patch(f"/api/v1/notes/{note['id']}", json={"content": "Changed raw"}, headers={**csrf, "If-Match": '"2"'})
    stale = client.post(f"/api/v1/notes/{note['id']}/refinements/{second['id']}/accept", json={}, headers=csrf)
    assert stale.status_code == 409


def test_restore_revision_creates_new_version(client):
    csrf = register(client)
    note = create(client, csrf)
    client.patch(f"/api/v1/notes/{note['id']}", json={"content": "Second"}, headers={**csrf, "If-Match": '"1"'})
    restored = client.post(f"/api/v1/notes/{note['id']}/revisions/1/restore", headers={**csrf, "If-Match": '"2"'})
    assert restored.status_code == 200
    assert restored.json()["content"] == note["content"] and restored.json()["version"] == 3
    assert [item["version"] for item in revisions(client, note["id"])] == [3, 2, 1]
    conflict = client.post(f"/api/v1/notes/{note['id']}/revisions/1/restore", headers={**csrf, "If-Match": '"2"'})
    assert conflict.status_code == 409 and conflict.json()["error"]["details"]["current_version"] == 3


def test_note_list_pagination_and_filters(client):
    csrf = register(client)
    folder = client.post("/api/v1/folders", json={"name": "Graphs"}, headers=csrf).json()
    for index in range(5):
        create(client, csrf, title=f"Note {index}", folder_id=folder["id"] if index % 2 else None)
    page = client.get("/api/v1/notes?limit=2&offset=0")
    assert page.headers["x-total-count"] == "5" and len(page.json()) == 2
    assert len(client.get(f"/api/v1/notes?folder_id={folder['id']}").json()) == 2
    assert client.get("/api/v1/notes?limit=500").status_code == 422


def test_folder_in_use_has_stable_code(client):
    csrf = register(client)
    folder = client.post("/api/v1/folders", json={"name": "Busy"}, headers=csrf).json()
    create(client, csrf, folder_id=folder["id"])
    response = client.delete(f"/api/v1/folders/{folder['id']}", headers=csrf)
    assert response.status_code == 409 and response.json()["error"]["code"] == "in_use"


def test_apostrophes_in_prose_are_not_masked():
    """D-20: quote-delimited spans swallowed prose between apostrophes."""
    masked = mask_technical_content("I don't think it's hard; use 'quoted' text and `code`.")
    assert "don't" in masked.text and "it's" in masked.text
    assert "'quoted'" not in masked.text and "`code`" not in masked.text
