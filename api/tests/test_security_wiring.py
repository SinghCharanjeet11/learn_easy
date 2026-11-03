from fastapi.routing import APIRoute
import pytest
from pydantic import ValidationError

from app.api.deps import get_current_user, require_csrf
from app.core.config import Settings
from app.main import create_app


def _dependency_calls(dependant):
    calls = set()
    for dependency in dependant.dependencies:
        if dependency.call is not None:
            calls.add(dependency.call)
        calls.update(_dependency_calls(dependency))
    return calls


def test_every_non_public_api_route_requires_authenticated_user():
    public = {
        ("/api/v1/health", "GET"),
        ("/api/v1/health/ready", "GET"),
        ("/api/v1/auth/register", "POST"),
        ("/api/v1/auth/login", "POST"),
    }
    routes = [route for route in create_app().routes if isinstance(route, APIRoute) and route.path.startswith("/api/v1/")]
    assert routes
    for route in routes:
        dependencies = _dependency_calls(route.dependant)
        for method in route.methods or set():
            if (route.path, method) in public:
                continue
            assert get_current_user in dependencies, f"{method} {route.path} is missing authentication"


def test_every_authenticated_mutation_requires_csrf():
    public_auth = {("/api/v1/auth/register", "POST"), ("/api/v1/auth/login", "POST")}
    routes = [route for route in create_app().routes if isinstance(route, APIRoute) and route.path.startswith("/api/v1/")]
    for route in routes:
        dependencies = _dependency_calls(route.dependant)
        for method in route.methods or set():
            if method not in {"POST", "PUT", "PATCH", "DELETE"} or (route.path, method) in public_auth:
                continue
            assert require_csrf in dependencies, f"{method} {route.path} is missing CSRF protection"


def test_production_settings_reject_unsafe_cookie_secret_or_cors_values():
    good = {"environment": "production", "secret_key": "x" * 48, "cookie_secure": True, "cors_origins": "https://learn.example"}
    assert Settings(**good).allowed_origins == ["https://learn.example"]
    for overrides in (
        {"secret_key": "replace-with-a-secret"},
        {"cookie_secure": False},
        {"cors_origins": "*"},
    ):
        with pytest.raises(ValidationError):
            Settings(**{**good, **overrides})
