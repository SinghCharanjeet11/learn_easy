from datetime import timedelta

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.core import security
from app.core.config import get_settings
from app.main import create_app

PASSWORD = "very-secure-pass"


def register(client: TestClient, email: str = "session@example.com") -> dict:
    response = client.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD})
    assert response.status_code == 201
    return {"X-CSRF-Token": response.json()["csrf_token"]}


def test_limit_query_param_cannot_raise_rate_limit_and_openapi_has_no_limit(client):
    """D-01: the old dependency exposed `limit` as a client query parameter."""
    csrf = register(client)
    body = {"ops": [{"op_id": "c", "op": "create", "source_line": 1, "values": [1]}]}
    limit, _ = get_settings().rate_limit("lab")
    codes = [client.post("/api/v1/code-lab/linked-list/run?limit=100000", json=body, headers=csrf).status_code for _ in range(limit + 1)]
    assert codes[-1] == 429
    for route in create_app().routes:
        if isinstance(route, APIRoute):
            names = {param.name for param in route.dependant.query_params}
            paginated = "offset" in names
            assert "limit" not in names or paginated, f"{route.path} exposes a client-controlled limit"


def test_auth_me_is_not_rate_limited(client):
    """D-02: /auth/me shared the 10/min credential limiter."""
    register(client)
    assert all(client.get("/api/v1/auth/me").status_code == 200 for _ in range(30))


def test_login_is_rate_limited_with_retry_after(client):
    register(client)
    client.cookies.clear()
    responses = [client.post("/api/v1/auth/login", json={"email": "session@example.com", "password": "wrong-password"}) for _ in range(6)]
    assert responses[0].json()["error"]["code"] == "invalid_credentials"
    assert responses[-1].status_code == 429 and responses[-1].headers["retry-after"]


def test_logout_revokes_the_session_token(client):
    csrf = register(client)
    token = client.cookies.get("access_token")
    assert client.post("/api/v1/auth/logout", headers=csrf).status_code == 200
    client.cookies.set("access_token", token)
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401 and response.json()["error"]["code"] == "auth_required"


def test_password_change_revokes_other_sessions_and_keeps_this_one(client):
    csrf = register(client)
    other = TestClient(client.app)
    other.cookies.set("access_token", client.cookies.get("access_token"))
    changed = client.post("/api/v1/auth/password", headers=csrf, json={"current_password": PASSWORD, "new_password": "another-long-passphrase"})
    assert changed.status_code == 200
    assert other.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me").status_code == 200
    wrong = client.post("/api/v1/auth/password", headers={"X-CSRF-Token": changed.json()["csrf_token"]}, json={"current_password": "not-it-at-all", "new_password": "yet-another-passphrase"})
    assert wrong.status_code == 401


def test_logout_all_revokes_every_session(client):
    csrf = register(client)
    token = client.cookies.get("access_token")
    assert client.post("/api/v1/auth/logout-all", headers=csrf).status_code == 200
    client.cookies.set("access_token", token)
    assert client.get("/api/v1/auth/me").status_code == 401


def test_account_deletion_removes_user_and_data(client):
    csrf = register(client)
    assert client.post("/api/v1/notes", json={"title": "Mine", "content": "x"}, headers=csrf).status_code == 201
    assert client.request("DELETE", "/api/v1/auth/account", headers=csrf, json={"password": "wrong-password"}).status_code == 401
    assert client.request("DELETE", "/api/v1/auth/account", headers=csrf, json={"password": PASSWORD}).status_code == 204
    from app.models.note import Note
    from app.models.user import User

    with client.testing_session_factory() as db:
        assert db.query(User).count() == 0 and db.query(Note).count() == 0


def test_session_is_renewed_after_half_its_lifetime_and_capped(client, monkeypatch):
    register(client)
    real_now = security.utcnow()
    monkeypatch.setattr(security, "utcnow", lambda: real_now + timedelta(minutes=20))
    from app.api import deps
    monkeypatch.setattr(deps, "utcnow", lambda: real_now + timedelta(minutes=20))
    renewed = client.get("/api/v1/auth/me")
    assert renewed.status_code == 200 and "access_token=" in renewed.headers.get("set-cookie", "")
    capped = real_now + timedelta(hours=get_settings().session_absolute_hours, minutes=1)
    monkeypatch.setattr(deps, "utcnow", lambda: capped)
    monkeypatch.setattr(security, "utcnow", lambda: capped - timedelta(minutes=1))
    assert client.get("/api/v1/auth/me").status_code == 401


def test_unauthenticated_mutation_gets_401_before_csrf_and_tampered_token_rejected(client):
    assert client.post("/api/v1/notes", json={"title": "x"}).status_code == 401
    register(client)
    client.cookies.set("access_token", client.cookies.get("access_token")[:-3] + "abc")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_security_headers_and_readiness(client):
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200 and response.json()["status"] == "ready"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "default-src 'none'" in response.headers["content-security-policy"]
    assert response.headers["x-request-id"]


def test_errors_carry_stable_codes_and_no_submitted_values(client):
    response = client.post("/api/v1/auth/register", json={"email": "not-an-email", "password": "secret-value-123"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert "secret-value-123" not in response.text
