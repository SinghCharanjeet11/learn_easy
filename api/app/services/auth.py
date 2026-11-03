from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Duplicate, InvalidCredentials, SemanticValidation
from app.core.security import SessionClaims, hash_password, verify_password
from app.models.operations import RevokedToken
from app.models.user import User


def normalize_email(email: str) -> str:
    return email.strip().lower()


def register_user(db: Session, email: str, password: str) -> User:
    normalized_email = normalize_email(email)
    if db.scalar(select(User.id).where(User.email == normalized_email)) is not None:
        raise Duplicate("An account with this email already exists")
    user = User(email=normalized_email, password_hash=hash_password(password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError as error:  # concurrent registration of the same email
        db.rollback()
        raise Duplicate("An account with this email already exists") from error
    db.refresh(user)
    return user


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == normalize_email(email)))
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentials("Invalid email or password")
    return user


def revoke_session(db: Session, claims: SessionClaims) -> None:
    if db.get(RevokedToken, claims.jti) is None:
        db.add(RevokedToken(jti=claims.jti, expires_at=claims.expires_at))
        db.commit()


def revoke_all_sessions(db: Session, user: User) -> None:
    user.token_version += 1
    db.commit()
    db.refresh(user)


def change_password(db: Session, user: User, current_password: str, new_password: str) -> User:
    if not verify_password(current_password, user.password_hash):
        raise InvalidCredentials("Current password is incorrect")
    if current_password == new_password:
        raise SemanticValidation("Choose a password different from the current one")
    user.password_hash = hash_password(new_password)
    revoke_all_sessions(db, user)
    return user


def delete_account(db: Session, user: User, password: str) -> None:
    if not verify_password(password, user.password_hash):
        raise InvalidCredentials("Password is incorrect")
    db.delete(user)
    db.commit()
