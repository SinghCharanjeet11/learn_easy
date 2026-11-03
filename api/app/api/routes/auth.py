from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.config import get_settings
from app.core.rate_limit import check_auth_rate_limit
from app.core.security import create_access_token, create_csrf_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest, UserResponse
from app.services.auth import authenticate_user, register_user

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(check_auth_rate_limit)])


def set_auth_cookies(response: Response, user: User, csrf: str) -> None:
    settings = get_settings()
    response.set_cookie("access_token", create_access_token(str(user.id)), httponly=True, secure=settings.cookie_secure, samesite="lax", max_age=settings.access_token_minutes * 60, path="/")
    response.set_cookie("csrf_token", csrf, httponly=False, secure=settings.cookie_secure, samesite="lax", max_age=settings.access_token_minutes * 60, path="/")


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    user = register_user(db, str(payload.email), payload.password)
    if user is None:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    csrf = create_csrf_token()
    set_auth_cookies(response, user, csrf)
    return AuthResponse(user=UserResponse.model_validate(user), csrf_token=csrf)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    user = authenticate_user(db, str(payload.email), payload.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    csrf = create_csrf_token()
    set_auth_cookies(response, user, csrf)
    return AuthResponse(user=UserResponse.model_validate(user), csrf_token=csrf)


@router.post("/logout", dependencies=[Depends(require_csrf)])
def logout(response: Response, user: User = Depends(get_current_user)) -> dict[str, str]:
    del user
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("csrf_token", path="/")
    return {"status": "logged_out", "mode": "demo"}


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> User:
    return user
