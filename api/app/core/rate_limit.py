import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.core.config import get_settings

_attempts: dict[str, deque[float]] = defaultdict(deque)


def check_route_rate_limit(request: Request, *, limit: int | None = None) -> None:
    settings = get_settings()
    address = request.client.host if request.client else "unknown"
    route = request.scope.get("route")
    route_pattern = getattr(route, "path", request.url.path)
    key = f"{address}:{route_pattern}"
    now = time.monotonic()
    if len(_attempts) > 10_000:
        stale_before = now - settings.auth_rate_window_seconds
        for old_key, old_attempts in list(_attempts.items()):
            while old_attempts and old_attempts[0] <= stale_before:
                old_attempts.popleft()
            if not old_attempts:
                _attempts.pop(old_key, None)
    attempts = _attempts[key]
    while attempts and now - attempts[0] > settings.auth_rate_window_seconds:
        attempts.popleft()
    if len(attempts) >= (limit or settings.auth_rate_limit):
        raise HTTPException(status_code=429, detail="Too many requests")
    attempts.append(now)


def check_auth_rate_limit(request: Request) -> None:
    check_route_rate_limit(request)
