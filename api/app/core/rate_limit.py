"""Server-configured, fixed-window rate limits.

Policies are chosen by route code only; no client-supplied value can change a limit. The store is
in-process for development and tests, or PostgreSQL so several API instances share one count.
"""
import hashlib
import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, Protocol

from fastapi import Depends, Request
from sqlalchemy import delete

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.errors import RateLimited
from app.models.operations import RateLimitBucket
from app.models.user import User


@dataclass(frozen=True)
class Policy:
    name: str
    subject: Literal["ip", "user"]


POLICIES = {
    "auth-credential": Policy("auth-credential", "ip"),
    "auth-email": Policy("auth-email", "ip"),
    "ai": Policy("ai", "user"),
    "ingest": Policy("ingest", "user"),
    "lab": Policy("lab", "user"),
    "learning-write": Policy("learning-write", "user"),
}


class RateLimitStore(Protocol):
    def hit(self, key: str, expires_at: int) -> int: ...


class MemoryStore:
    def __init__(self) -> None:
        self.buckets: dict[str, tuple[int, int]] = {}

    def hit(self, key: str, expires_at: int) -> int:
        if len(self.buckets) > 10_000:
            now = int(time.time())
            self.buckets = {name: value for name, value in self.buckets.items() if value[1] > now}
        count = self.buckets.get(key, (0, expires_at))[0] + 1
        self.buckets[key] = (count, expires_at)
        return count

    def clear(self) -> None:
        self.buckets.clear()


class PostgresStore:
    """Atomic upsert in its own short transaction so request rollbacks never undo a count."""

    def hit(self, key: str, expires_at: int) -> int:
        from sqlalchemy.dialects.postgresql import insert

        from app.db.session import engine

        statement = insert(RateLimitBucket).values(key=key, count=1, expires_at=expires_at)
        statement = statement.on_conflict_do_update(index_elements=["key"], set_={"count": RateLimitBucket.count + 1}).returning(RateLimitBucket.count)
        with engine.begin() as connection:
            return int(connection.execute(statement).scalar_one())


memory_store = MemoryStore()


def _store() -> RateLimitStore:
    return PostgresStore() if get_settings().rate_limit_backend == "postgres" else memory_store


def purge_expired_buckets(db) -> int:
    result = db.execute(delete(RateLimitBucket).where(RateLimitBucket.expires_at < int(time.time())))
    return result.rowcount or 0


def hit_policy(policy_name: str, subject: str, route: str) -> None:
    limit, window = get_settings().rate_limit(policy_name)
    now = time.time()
    window_index = math.floor(now / window)
    expires_at = (window_index + 1) * window
    key = f"{policy_name}:{route}:{subject}:{window_index}"[:200]
    if _store().hit(key, expires_at) > limit:
        retry_after = max(1, math.ceil(expires_at - now))
        raise RateLimited("Too many requests", headers={"Retry-After": str(retry_after)})


def client_ip(request: Request) -> str:
    # uvicorn --proxy-headers --forwarded-allow-ips sets request.client from trusted proxies only.
    return request.client.host if request.client else "unknown"


def hashed(value: str) -> str:
    return hashlib.sha256(value.casefold().encode("utf-8")).hexdigest()[:32]


def _route(request: Request) -> str:
    route = request.scope.get("route")
    return getattr(route, "path", request.url.path)


def rate_limit(policy_name: str) -> Callable[..., None]:
    """Dependency enforcing a named policy. It takes no client-visible parameters."""
    policy = POLICIES[policy_name]
    if policy.subject == "ip":
        def ip_dependency(request: Request) -> None:
            hit_policy(policy.name, client_ip(request), _route(request))
        return ip_dependency

    def user_dependency(request: Request, user: User = Depends(get_current_user)) -> None:
        hit_policy(policy.name, f"user-{user.id}", _route(request))
    return user_dependency
