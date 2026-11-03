import hashlib
import math
import re
from collections.abc import Sequence
from typing import Protocol


class EmbeddingAdapter(Protocol):
    mode: str

    def embed(self, text: str) -> list[float]: ...


class RerankerAdapter(Protocol):
    mode: str

    def rerank(self, query: str, candidates: Sequence[object]) -> list[object]: ...


class DemoHashEmbedder:
    """Stable token hashing for local demos; it is not a semantic embedding model."""

    mode = "demo"

    def __init__(self, dimensions: int = 128):
        self.dimensions = dimensions

    def embed(self, text: str) -> list[float]:
        vector = [0.0] * self.dimensions
        tokens = re.findall(r"[\w'-]{2,}", text.casefold())
        for token in tokens:
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            index = int.from_bytes(digest[:4], "big") % self.dimensions
            vector[index] += 1.0 if digest[4] & 1 else -1.0
        norm = math.sqrt(sum(value * value for value in vector))
        return [value / norm for value in vector] if norm else vector


class DemoPassThroughReranker:
    mode = "demo"

    def rerank(self, query: str, candidates: Sequence[object]) -> list[object]:
        del query
        return list(candidates)


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> float:
    if len(left) != len(right) or not left:
        return 0.0
    return sum(a * b for a, b in zip(left, right, strict=True))
