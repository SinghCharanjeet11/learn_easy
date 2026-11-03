from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.modes import ProviderMode


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class AccountDeleteRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    mode: ProviderMode = "demo"


class AuthResponse(BaseModel):
    user: UserResponse
    csrf_token: str
    mode: ProviderMode = "demo"


class StatusResponse(BaseModel):
    status: str
    mode: ProviderMode = "demo"
