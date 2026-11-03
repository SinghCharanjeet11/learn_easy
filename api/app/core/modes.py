"""Report whether each AI capability runs against a configured provider ("live") or a demo adapter."""
from typing import Literal

from fastapi import Request

from app.core.config import get_settings

ProviderMode = Literal["demo", "live"]
CHAT_CAPABILITIES = ("refinement", "assessment", "tutor")


def capability_mode(capability: str) -> ProviderMode:
    settings = get_settings()
    if capability in CHAT_CAPABILITIES:
        return "live" if settings.chat_provider(capability) else "demo"
    if capability == "transcription":
        return "live" if settings.transcription_api_url and settings.transcription_api_key else "demo"
    if capability == "embedding":
        return "live" if settings.embedding_api_url and settings.embedding_api_key else "demo"
    return "demo"


def deployment_mode() -> ProviderMode:
    return "live" if any(capability_mode(name) == "live" for name in (*CHAT_CAPABILITIES, "transcription", "embedding")) else "demo"


def request_mode(request: Request) -> ProviderMode:
    return getattr(request.state, "mode", None) or deployment_mode()


def uses_capability(capability: str):
    """Route dependency that records the capability so error envelopes report its mode."""

    def dependency(request: Request) -> None:
        request.state.mode = capability_mode(capability)

    return dependency
