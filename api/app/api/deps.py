from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get("access_token")
    subject = decode_access_token(token) if token else None
    if subject is None or not subject.isdigit():
        raise HTTPException(status_code=401, detail="Authentication required")
    user = db.get(User, int(subject))
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    return user


def require_csrf(request: Request, csrf_header: str | None = Header(default=None, alias="X-CSRF-Token")) -> None:
    cookie = request.cookies.get("csrf_token")
    if not cookie or not csrf_header or not __import__("hmac").compare_digest(cookie, csrf_header):
        raise HTTPException(status_code=403, detail="CSRF validation failed")
