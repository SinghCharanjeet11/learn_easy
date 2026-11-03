"""Shared OpenAI-compatible HTTP clients. Every live AI capability goes through these."""
import json
from typing import TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.core.errors import ProviderError

T = TypeVar("T", bound=BaseModel)
_TRANSIENT_STATUS = {408, 409, 425, 429, 500, 502, 503, 504}


def _post(url: str, key: str, payload: dict | None = None, *, timeout: float, files=None, data=None) -> dict:
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(url, headers={"Authorization": f"Bearer {key}"}, json=payload, files=files, data=data)
    except httpx.TimeoutException as error:
        raise ProviderError("The AI provider timed out", transient=True) from error
    except httpx.HTTPError as error:
        raise ProviderError("The AI provider could not be reached", transient=True) from error
    if response.status_code >= 400:
        # Never echo provider bodies or URLs: they may contain account details.
        raise ProviderError(f"The AI provider returned HTTP {response.status_code}", transient=response.status_code in _TRANSIENT_STATUS)
    try:
        return response.json()
    except ValueError as error:
        raise ProviderError("The AI provider returned a non-JSON response") from error


class ChatClient:
    def __init__(self, url: str, key: str, model: str, timeout: float | None = None):
        self.url, self.key, self.model = url, key, model
        self.timeout = timeout or get_settings().provider_timeout_seconds

    def _content(self, messages: list[dict], **options) -> str:
        payload = _post(self.url, self.key, {"model": self.model, "messages": messages, **options}, timeout=self.timeout)
        try:
            content = payload["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as error:
            raise ProviderError("The AI provider returned an unexpected response shape") from error
        if not isinstance(content, str):
            raise ProviderError("The AI provider returned an unexpected response shape")
        return content

    def complete_text(self, messages: list[dict], *, temperature: float = 0.2) -> str:
        return self._content(messages, temperature=temperature)

    def complete_json(self, messages: list[dict], schema: type[T], *, temperature: float = 0.0) -> T:
        content = self._content(messages, temperature=temperature, response_format={"type": "json_object"})
        try:
            return schema.model_validate(json.loads(content))
        except (ValueError, ValidationError) as error:
            raise ProviderError("The AI provider returned output that failed schema validation") from error


def chat_client(capability: str) -> ChatClient | None:
    provider = get_settings().chat_provider(capability)
    return ChatClient(*provider) if provider else None


class EmbeddingClient:
    def __init__(self, url: str, key: str, model: str, dimensions: int):
        self.url, self.key, self.model, self.dimensions = url, key, model, dimensions

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), 64):
            batch = texts[start:start + 64]
            payload = _post(self.url, self.key, {"model": self.model, "input": batch, "dimensions": self.dimensions}, timeout=get_settings().provider_timeout_seconds)
            try:
                items = sorted(payload["data"], key=lambda item: item["index"])
                result = [[float(value) for value in item["embedding"]] for item in items]
            except (KeyError, TypeError, ValueError) as error:
                raise ProviderError("The embedding provider returned an unexpected response shape") from error
            if len(result) != len(batch) or any(len(vector) != self.dimensions for vector in result):
                raise ProviderError("The embedding provider returned vectors of the wrong size")
            vectors.extend(result)
        return vectors


def transcribe_audio(audio: bytes, filename: str, content_type: str) -> str:
    settings = get_settings()
    payload = _post(
        settings.transcription_api_url or "", settings.transcription_api_key or "",
        timeout=90, data={"model": settings.transcription_model}, files={"file": (filename, audio, content_type)},
    )
    text = payload.get("text") if isinstance(payload, dict) else None
    if not isinstance(text, str):
        raise ProviderError("The transcription provider returned an unexpected response shape")
    return text
