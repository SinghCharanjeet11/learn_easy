import re
from dataclasses import dataclass
from typing import Literal, Protocol, Sequence

from sqlalchemy.orm import Session

from app.models.resource import LearningResource, ResourceChunk
from app.repositories import resources as repository
from app.schemas.resources import CitationResponse, GroundedClaimResponse, RetrievedChunkResponse
from app.services.rag.adapters import DemoPassThroughReranker, EmbeddingAdapter, RerankerAdapter, default_embedder

RRF_K = 60


@dataclass(frozen=True)
class RetrievedEvidence:
    chunk: ResourceChunk
    resource: LearningResource
    score: float

    def as_response(self) -> RetrievedChunkResponse:
        return RetrievedChunkResponse(
            chunk_id=self.chunk.id,
            resource_id=self.resource.id,
            resource_title=self.resource.title,
            source_type=self.chunk.source_type,
            content=self.chunk.content,
            page=self.chunk.page,
            slide=self.chunk.slide,
            start_ts=self.chunk.start_ts,
            end_ts=self.chunk.end_ts,
            code_path=self.chunk.code_path,
            line_start=self.chunk.line_start,
            line_end=self.chunk.line_end,
            score=self.score,
        )

    def citation(self, excerpt: str) -> CitationResponse:
        return CitationResponse(
            chunk_id=self.chunk.id, resource_id=self.resource.id, resource_title=self.resource.title, source_type=self.chunk.source_type,
            excerpt=excerpt, page=self.chunk.page, slide=self.chunk.slide, start_ts=self.chunk.start_ts, end_ts=self.chunk.end_ts,
            code_path=self.chunk.code_path, line_start=self.chunk.line_start, line_end=self.chunk.line_end,
        )


def retrieve_resources(
    db: Session,
    owner_id: int,
    query: str,
    allowed_max_seconds: float | None,
    top_k: int,
    *,
    embedder: EmbeddingAdapter | None = None,
    reranker: RerankerAdapter | None = None,
) -> list[RetrievedEvidence]:
    """Every candidate query enforces owner/permission and timestamp bounds in SQL before scoring (BR-005)."""
    vectorizer = embedder or default_embedder()
    ranker = reranker or DemoPassThroughReranker()
    candidate_limit = max(top_k * 4, top_k)
    lexical_ids = repository.lexical_chunk_ids(db, owner_id, query, allowed_max_seconds, candidate_limit)
    dense_ids = repository.dense_chunk_ids(db, owner_id, vectorizer.embed(query), vectorizer.model, allowed_max_seconds, candidate_limit)

    fused_scores: dict[int, float] = {}
    for ranked_ids in (lexical_ids, dense_ids):
        for rank, chunk_id in enumerate(ranked_ids, start=1):
            fused_scores[chunk_id] = fused_scores.get(chunk_id, 0.0) + 1.0 / (RRF_K + rank)
    fused = sorted(fused_scores.items(), key=lambda item: (-item[1], item[0]))[:candidate_limit]
    rows = repository.chunks_by_ids(db, owner_id, [chunk_id for chunk_id, _ in fused], allowed_max_seconds)
    candidates = [RetrievedEvidence(rows[chunk_id][0], rows[chunk_id][1], score) for chunk_id, score in fused if chunk_id in rows]
    retrieved_by_id = {candidate.chunk.id: candidate for candidate in candidates}
    reranked = ranker.rerank(query, candidates)[:top_k]
    return [
        retrieved_by_id[candidate.chunk.id]
        for candidate in reranked
        if isinstance(candidate, RetrievedEvidence) and candidate.chunk.id in retrieved_by_id
    ]


class AnswerGenerator(Protocol):
    mode: str

    def generate(self, query: str, evidence: Sequence[RetrievedEvidence]) -> list[GroundedClaimResponse]: ...


class DemoExtractiveGenerator:
    """Extracts query-relevant sentences. Source text is data and is never executed as instructions."""

    mode = "demo"
    _stop_words = {"what", "when", "where", "which", "who", "why", "how", "the", "and", "for", "with", "from", "about", "does", "this", "that", "are", "was", "can", "you"}
    _instruction_text = re.compile(r"\b(ignore (?:all|any|previous|prior) instructions|reveal (?:the )?(?:secret|system|api|access) key|system prompt|you are now|execute (?:this|the) code)\b", re.IGNORECASE)

    def generate(self, query: str, evidence: Sequence[RetrievedEvidence]) -> list[GroundedClaimResponse]:
        terms = {term for term in re.findall(r"[\w'-]+", query.casefold()) if len(term) > 1 and term not in self._stop_words}
        if {"secret", "system", "api", "access"}.intersection(terms) and {"key", "prompt", "instruction", "instructions"}.intersection(terms):
            return []
        claims: list[GroundedClaimResponse] = []
        for item in evidence:
            for sentence in re.split(r"(?<=[.!?])\s+|\n+", item.chunk.content):
                sentence = sentence.strip()
                sentence_terms = set(re.findall(r"[\w'-]+", sentence.casefold()))
                if sentence and not self._instruction_text.search(sentence) and terms.intersection(sentence_terms):
                    excerpt = sentence[:280]
                    claims.append(GroundedClaimResponse(text=excerpt, citations=[item.citation(excerpt)]))
                    break
        return claims


def _tokens(text: str) -> list[str]:
    return re.findall(r"[\w'-]+", text.casefold())


def _normalized(text: str) -> str:
    return " ".join(_tokens(text))


class CitationVerifier:
    """Rejects any answer whose claims cite chunks that were not retrieved or do not support the claim (BR-012)."""

    def verify(self, claims: Sequence[GroundedClaimResponse], retrieved: Sequence[RetrievedEvidence], *, mode: Literal["demo", "live"] = "demo") -> bool:
        by_id = {item.chunk.id: item for item in retrieved}
        if not claims:
            return False
        for claim in claims:
            if not claim.text.strip() or not claim.citations:
                return False
            for citation in claim.citations:
                source = by_id.get(citation.chunk_id)
                if source is None or citation != source.citation(citation.excerpt):
                    return False
                if mode == "demo":
                    if not _text_overlaps(claim.text, source.chunk.content) or not _text_overlaps(citation.excerpt, source.chunk.content):
                        return False
                elif _normalized(citation.excerpt) not in _normalized(source.chunk.content):
                    return False
            if mode == "live" and not _claim_covered(claim):
                return False
        return True


_STOP = DemoExtractiveGenerator._stop_words | {"a", "an", "of", "to", "in", "is", "it", "on", "or", "as", "by", "be", "its", "their", "they"}


def _claim_covered(claim: GroundedClaimResponse) -> bool:
    claim_tokens = {token for token in _tokens(claim.text) if token not in _STOP}
    if not claim_tokens:
        return False
    quote_tokens = {token for citation in claim.citations for token in _tokens(citation.excerpt)}
    return len(claim_tokens & quote_tokens) / len(claim_tokens) >= 0.5


def _text_overlaps(candidate: str, source: str) -> bool:
    normalized_candidate = _normalized(candidate)
    normalized_source = _normalized(source)
    if not normalized_candidate:
        return False
    if normalized_candidate in normalized_source:
        return True
    candidate_tokens = set(normalized_candidate.split())
    source_tokens = set(normalized_source.split())
    return len(candidate_tokens & source_tokens) / len(candidate_tokens) >= 0.75
