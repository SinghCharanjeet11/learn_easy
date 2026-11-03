import hmac
from datetime import timedelta

from fastapi import Depends, Header, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import SessionClaims, create_access_token, decode_access_token, utcnow
from app.db.session import get_db
from app.models.operations import RevokedToken
from app.models.user import User

ACCESS_COOKIE = "access_token"
CSRF_COOKIE = "csrf_token"


def set_session_cookies(response: Response, user: User, csrf: str, auth_time=None) -> SessionClaims:
    settings = get_settings()
    token, claims = create_access_token(user.id, user.token_version, auth_time)
    max_age = settings.access_token_minutes * 60
    response.set_cookie(ACCESS_COOKIE, token, httponly=True, secure=settings.cookie_secure, samesite="lax", max_age=max_age, path="/")
    response.set_cookie(CSRF_COOKIE, csrf, httponly=False, secure=settings.cookie_secure, samesite="lax", max_age=max_age, path="/")
    return claims


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


def current_claims(request: Request) -> SessionClaims | None:
    token = request.cookies.get(ACCESS_COOKIE)
    return decode_access_token(token) if token else None


def get_current_user(request: Request, response: Response, db: Session = Depends(get_db)) -> User:
    """Authenticate the session cookie and renew it once it passes half of its lifetime."""
    settings = get_settings()
    claims = current_claims(request)
    user = db.get(User, claims.user_id) if claims else None
    now = utcnow()
    if (
        claims is None
        or user is None
        or claims.version != user.token_version
        or now - claims.auth_time > timedelta(hours=settings.session_absolute_hours)
        or db.get(RevokedToken, claims.jti) is not None
    ):
        raise HTTPException(status_code=401, detail="Authentication required")
    request.state.session_claims = claims
    lifetime = timedelta(minutes=settings.access_token_minutes)
    if claims.expires_at - now < lifetime / 2 and not getattr(request.state, "session_renewed", False):
        request.state.session_renewed = True
        csrf = request.cookies.get(CSRF_COOKIE) or ""
        if csrf:
            set_session_cookies(response, user, csrf, claims.auth_time)
    return user


def require_csrf(
    request: Request,
    _user: User = Depends(get_current_user),
    csrf_header: str | None = Header(default=None, alias="X-CSRF-Token"),
) -> None:
    """Double-submit CSRF check. Depends on the session so unauthenticated requests get 401, not 403."""
    cookie = request.cookies.get(CSRF_COOKIE)
    if not cookie or not csrf_header or not hmac.compare_digest(cookie, csrf_header):
        raise HTTPException(status_code=403, detail="CSRF validation failed")
