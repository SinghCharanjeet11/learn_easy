from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "LearnEasy API"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://learneasy:learneasy@localhost:5432/learneasy"
    secret_key: str = "change-me-in-production-use-a-long-random-secret"
    access_token_minutes: int = 30
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:3000"
    auth_rate_limit: int = 10
    auth_rate_window_seconds: int = 60
    resource_upload_max_bytes: int = 10_000_000
    transcription_max_bytes: int = 20_000_000
    transcription_retain_audio: bool = False
    transcription_api_url: str | None = None
    transcription_api_key: str | None = None
    refinement_api_url: str | None = None
    refinement_api_key: str | None = None
    refinement_model: str = "gpt-4o-mini"

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.environment.casefold() in {"production", "prod"}:
            if len(self.secret_key) < 32 or self.secret_key.startswith("change-me") or "replace-with" in self.secret_key:
                raise ValueError("Production requires a unique SECRET_KEY of at least 32 characters")
            if not self.cookie_secure:
                raise ValueError("Production requires COOKIE_SECURE=true")
            if not self.allowed_origins or "*" in self.allowed_origins:
                raise ValueError("Production CORS_ORIGINS must contain explicit origins")
        return self

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
