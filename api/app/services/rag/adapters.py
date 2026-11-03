import hashlib
import math
import re
from collections.abc import Sequence
from typing import Protocol

from app.core.config import get_settings
from app.services.providers.llm import EmbeddingClient

DEMO_EMBEDDING_MODEL = "demo-hash-v1"


class EmbeddingAdapter(Protocol):
    mode: str
    model: str

    def embed(self, text: str) -> list[float]: ...

    def embed_many(self, texts: Sequence[str]) -> list[list[float]]: ...


class RerankerAdapter(Protocol):
    mode: str

    def rerank(self, query: str, candidates: Sequence[object]) -> list[object]: ...


class DemoHashEmbedder:
    """Stable token hashing for local demos; it is not a semantic embedding model."""

    mode = "demo"
    model = DEMO_EMBEDDING_MODEL

    def __init__(self, dimensions: int | None = None):
        self.dimensions = dimensions or get_settings().embedding_dimensions

    def embed(self, text: str) -> list[float]:
        vector = [0.0] * self.dimensions
        tokens = re.findall(r"[\w'-]{2,}", text.casefold())
        for token in tokens:
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            index = int.from_bytes(digest[:4], "big") % self.dimensions
            vector[index] += 1.0 if digest[4] & 1 else -1.0
        norm = math.sqrt(sum(value * value for value in vector))
        return [value / norm for value in vector] if norm else vector

    def embed_many(self, texts: Sequence[str]) -> list[list[float]]:
        return [self.embed(text) for text in texts]


class OpenAICompatibleEmbedder:
    mode = "live"

    def __init__(self, client: EmbeddingClient):
        self.client = client
        self.model = client.model

    def embed(self, text: str) -> list[float]:
        return self.client.embed_batch([text])[0]

    def embed_many(self, texts: Sequence[str]) -> list[list[float]]:
        return self.client.embed_batch(list(texts))


def default_embedder() -> EmbeddingAdapter:
    settings = get_settings()
    if settings.embedding_api_url and settings.embedding_api_key:
        return OpenAICompatibleEmbedder(EmbeddingClient(settings.embedding_api_url, settings.embedding_api_key, settings.embedding_model, settings.embedding_dimensions))
    return DemoHashEmbedder()


class DemoPassThroughReranker:
    mode = "demo"

    def rerank(self, query: str, candidates: Sequence[object]) -> list[object]:
        del query
        return list(candidates)


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> float:
    if len(left) != len(right) or not left:
        return 0.0
    return sum(a * b for a, b in zip(left, right, strict=True))
