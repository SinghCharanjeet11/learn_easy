def test_register_login_me_and_logout(client):
    response = client.post("/api/v1/auth/register", json={"email": "student@example.com", "password": "very-secure-pass"})
    assert response.status_code == 201
    assert response.json()["mode"] == "demo"
    csrf = response.json()["csrf_token"]
    assert "httponly" in response.headers["set-cookie"].lower()
    current_user = client.get("/api/v1/auth/me")
    assert current_user.status_code == 200
    assert current_user.json()["mode"] == "demo"
    assert client.post("/api/v1/auth/logout").status_code == 403
    logout = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert logout.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401
    login = client.post("/api/v1/auth/login", json={"email": "student@example.com", "password": "very-secure-pass"})
    assert login.status_code == 200
    assert client.get("/api/v1/auth/me").json()["email"] == "student@example.com"


def test_duplicate_registration_and_invalid_login(client):
    body = {"email": "student@example.com", "password": "very-secure-pass"}
    assert client.post("/api/v1/auth/register", json=body).status_code == 201
    assert client.post("/api/v1/auth/register", json=body).status_code == 409
    assert client.post("/api/v1/auth/login", json={"email": body["email"], "password": "wrong-password"}).status_code == 401


def test_protected_endpoint_requires_auth_and_returns_error_envelope(client):
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Authentication required"
    assert response.json()["request_id"]
