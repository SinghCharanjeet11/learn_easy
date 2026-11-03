from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import clear_session_cookies, current_claims, get_current_user, require_csrf, set_session_cookies
from app.core.modes import deployment_mode
from app.core.rate_limit import hashed, hit_policy, rate_limit
from app.core.security import create_csrf_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import AccountDeleteRequest, AuthResponse, LoginRequest, PasswordChangeRequest, RegisterRequest, StatusResponse, UserResponse
from app.services import auth as service

router = APIRouter(prefix="/auth", tags=["auth"])
credential_limit = Depends(rate_limit("auth-credential"))


def _user(user: User) -> UserResponse:
    return UserResponse(id=user.id, email=user.email, mode=deployment_mode())


def _session(response: Response, user: User) -> AuthResponse:
    csrf = create_csrf_token()
    set_session_cookies(response, user, csrf)
    return AuthResponse(user=_user(user), csrf_token=csrf, mode=deployment_mode())


@router.post("/register", response_model=AuthResponse, status_code=201, dependencies=[credential_limit])
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    return _session(response, service.register_user(db, str(payload.email), payload.password))


@router.post("/login", response_model=AuthResponse, dependencies=[credential_limit])
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    hit_policy("auth-email", hashed(str(payload.email)), "/auth/login")
    return _session(response, service.authenticate_user(db, str(payload.email), payload.password))


@router.post("/logout", response_model=StatusResponse, dependencies=[Depends(require_csrf)])
def logout(request: Request, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> StatusResponse:
    del user
    claims = current_claims(request)
    if claims is not None:
        service.revoke_session(db, claims)
    clear_session_cookies(response)
    return StatusResponse(status="logged_out", mode=deployment_mode())


@router.post("/logout-all", response_model=StatusResponse, dependencies=[Depends(require_csrf)])
def logout_all(response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> StatusResponse:
    service.revoke_all_sessions(db, user)
    clear_session_cookies(response)
    return StatusResponse(status="logged_out_everywhere", mode=deployment_mode())


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return _user(user)


@router.post("/password", response_model=AuthResponse, dependencies=[Depends(require_csrf), credential_limit])
def change_password(payload: PasswordChangeRequest, response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AuthResponse:
    updated = service.change_password(db, user, payload.current_password, payload.new_password)
    return _session(response, updated)


@router.delete("/account", status_code=204, dependencies=[Depends(require_csrf), credential_limit])
def delete_account(payload: AccountDeleteRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    service.delete_account(db, user, payload.password)
    response = Response(status_code=204)
    clear_session_cookies(response)
    return response
