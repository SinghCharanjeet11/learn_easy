import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from jose import JWTError, jwt

from app.core.config import get_settings

_hasher = PasswordHasher()
ALGORITHM = "HS256"


def utcnow() -> datetime:
    """Single clock for token logic; tests monkeypatch it."""
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class SessionClaims:
    user_id: int
    version: int
    jti: str
    issued_at: datetime
    expires_at: datetime
    auth_time: datetime


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except Exception:
        return False


def create_access_token(user_id: int, token_version: int, auth_time: datetime | None = None) -> tuple[str, SessionClaims]:
    settings = get_settings()
    now = utcnow()
    claims = SessionClaims(
        user_id=user_id,
        version=token_version,
        jti=secrets.token_hex(16),
        issued_at=now,
        expires_at=now + timedelta(minutes=settings.access_token_minutes),
        auth_time=auth_time or now,
    )
    payload = {
        "sub": str(user_id), "ver": token_version, "jti": claims.jti,
        "iat": int(now.timestamp()), "exp": int(claims.expires_at.timestamp()), "auth_time": int(claims.auth_time.timestamp()),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM), claims


def decode_access_token(token: str) -> SessionClaims | None:
    try:
        payload = jwt.decode(token, get_settings().secret_key, algorithms=[ALGORITHM], options={"verify_exp": False})
    except JWTError:
        return None
    try:
        claims = SessionClaims(
            user_id=int(payload["sub"]),
            version=int(payload["ver"]),
            jti=str(payload["jti"]),
            issued_at=datetime.fromtimestamp(int(payload["iat"]), timezone.utc),
            expires_at=datetime.fromtimestamp(int(payload["exp"]), timezone.utc),
            auth_time=datetime.fromtimestamp(int(payload["auth_time"]), timezone.utc),
        )
    except (KeyError, TypeError, ValueError):
        return None
    if claims.expires_at <= utcnow():
        return None
    return claims


def create_csrf_token() -> str:
    return secrets.token_urlsafe(32)
