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
    session_absolute_hours: int = 12
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:3000"
    expose_api_docs: bool = True
    log_format: str = "text"

    # Rate limits: "<limit>/<window seconds>". Backend: memory (single process) or postgres (shared).
    rate_limit_backend: str = "memory"
    auth_rate_limit: int = 10
    auth_rate_window_seconds: int = 60
    rate_limit_auth_email: str = "5/60"
    rate_limit_ai: str = "20/60"
    rate_limit_ingest: str = "10/60"
    rate_limit_lab: str = "60/60"
    rate_limit_learning_write: str = "30/60"

    resource_upload_max_bytes: int = 10_000_000
    transcription_max_bytes: int = 20_000_000
    transcription_retain_audio: bool = False
    transcription_audio_retention_days: int = 7
    job_retention_days: int = 30
    jobs_inline: bool = True
    worker_poll_seconds: float = 1.0
    job_lease_seconds: int = 120
    ingest_sync_max_chunks: int = 64

    # Providers. LLM_* is the shared default; per-capability settings override it.
    provider_timeout_seconds: float = 45
    llm_api_url: str | None = None
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"
    refinement_api_url: str | None = None
    refinement_api_key: str | None = None
    refinement_model: str | None = None
    tutor_api_url: str | None = None
    tutor_api_key: str | None = None
    tutor_model: str | None = None
    assessment_api_url: str | None = None
    assessment_api_key: str | None = None
    assessment_model: str | None = None
    transcription_api_url: str | None = None
    transcription_api_key: str | None = None
    transcription_model: str = "whisper-1"
    embedding_api_url: str | None = None
    embedding_api_key: str | None = None
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.is_production:
            if len(self.secret_key) < 32 or self.secret_key.startswith("change-me") or "replace-with" in self.secret_key:
                raise ValueError("Production requires a unique SECRET_KEY of at least 32 characters")
            if not self.cookie_secure:
                raise ValueError("Production requires COOKIE_SECURE=true")
            if not self.allowed_origins or "*" in self.allowed_origins:
                raise ValueError("Production CORS_ORIGINS must contain explicit origins")
        for prefix in ("llm", "refinement", "tutor", "assessment", "transcription", "embedding"):
            url, key = getattr(self, f"{prefix}_api_url"), getattr(self, f"{prefix}_api_key")
            if bool(url) != bool(key):
                raise ValueError(f"{prefix.upper()}_API_URL and {prefix.upper()}_API_KEY must be set together")
        return self

    @property
    def is_production(self) -> bool:
        return self.environment.casefold() in {"production", "prod"}

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def chat_provider(self, capability: str) -> tuple[str, str, str] | None:
        """Endpoint, key and model for a chat capability.

        Order: the capability's own settings, then REFINEMENT_* (the variables earlier releases used for
        every chat feature), then the shared LLM_* defaults.
        """
        for prefix in dict.fromkeys((capability, "refinement", "llm")):
            url, key = getattr(self, f"{prefix}_api_url", None), getattr(self, f"{prefix}_api_key", None)
            if url and key:
                return url, key, getattr(self, f"{prefix}_model", None) or self.llm_model
        return None

    def rate_limit(self, name: str) -> tuple[int, int]:
        if name == "auth-credential":
            return self.auth_rate_limit, self.auth_rate_window_seconds
        raw = getattr(self, f"rate_limit_{name.replace('-', '_')}")
        limit, window = raw.split("/", 1)
        return int(limit), int(window)


@lru_cache
def get_settings() -> Settings:
    return Settings()
