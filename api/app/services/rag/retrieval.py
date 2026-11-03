import re
from dataclasses import dataclass
from typing import Protocol, Sequence

from sqlalchemy.orm import Session

from app.models.resource import LearningResource, ResourceChunk
from app.repositories.resources import eligible_chunks, lexical_chunk_ids
from app.schemas.resources import CitationResponse, GroundedClaimResponse, RetrievedChunkResponse
from app.services.rag.adapters import DemoHashEmbedder, DemoPassThroughReranker, EmbeddingAdapter, RerankerAdapter, cosine_similarity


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
    """All candidate reads enforce owner/permission and timestamp bounds in SQL before scoring."""
    vectorizer = embedder or DemoHashEmbedder()
    ranker = reranker or DemoPassThroughReranker()
    eligible = eligible_chunks(db, owner_id, allowed_max_seconds)
    if not eligible:
        return []

    lexical_ids = lexical_chunk_ids(db, owner_id, query, allowed_max_seconds, eligible)
    query_vector = vectorizer.embed(query)
    dense = sorted(
        ((cosine_similarity(query_vector, chunk.embedding), chunk.id) for chunk, _resource in eligible),
        key=lambda pair: (-pair[0], pair[1]),
    )
    dense_ids = [chunk_id for score, chunk_id in dense if score >= 0.12]

    fused_scores: dict[int, float] = {}
    for ranked_ids in (lexical_ids, dense_ids):
        for rank, chunk_id in enumerate(ranked_ids, start=1):
            fused_scores[chunk_id] = fused_scores.get(chunk_id, 0.0) + 1.0 / (60 + rank)
    by_id = {chunk.id: (chunk, resource) for chunk, resource in eligible}
    fused = sorted(fused_scores.items(), key=lambda item: (-item[1], item[0]))[: max(top_k * 4, top_k)]
    candidates = [RetrievedEvidence(by_id[chunk_id][0], by_id[chunk_id][1], score) for chunk_id, score in fused]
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
            sentences = re.split(r"(?<=[.!?])\s+|\n+", item.chunk.content)
            for sentence in sentences:
                sentence = sentence.strip()
                sentence_terms = set(re.findall(r"[\w'-]+", sentence.casefold()))
                if sentence and not self._instruction_text.search(sentence) and terms.intersection(sentence_terms):
                    excerpt = sentence[:280]
                    citation = CitationResponse(
                        chunk_id=item.chunk.id,
                        resource_id=item.resource.id,
                        resource_title=item.resource.title,
                        source_type=item.chunk.source_type,
                        excerpt=excerpt,
                        page=item.chunk.page,
                        slide=item.chunk.slide,
                        start_ts=item.chunk.start_ts,
                        end_ts=item.chunk.end_ts,
                        code_path=item.chunk.code_path,
                        line_start=item.chunk.line_start,
                        line_end=item.chunk.line_end,
                    )
                    claims.append(GroundedClaimResponse(text=excerpt, citations=[citation]))
                    break
        return claims


class CitationVerifier:
    def verify(self, claims: Sequence[GroundedClaimResponse], retrieved: Sequence[RetrievedEvidence]) -> bool:
        by_id = {item.chunk.id: item for item in retrieved}
        if not claims:
            return False
        for claim in claims:
            if not claim.text.strip() or not claim.citations:
                return False
            for citation in claim.citations:
                source = by_id.get(citation.chunk_id)
                if source is None or citation.resource_id != source.resource.id:
                    return False
                if citation.resource_title != source.resource.title or citation.source_type != source.chunk.source_type:
                    return False
                if citation.page != source.chunk.page or citation.slide != source.chunk.slide:
                    return False
                if citation.start_ts != source.chunk.start_ts or citation.end_ts != source.chunk.end_ts:
                    return False
                if citation.code_path != source.chunk.code_path or citation.line_start != source.chunk.line_start or citation.line_end != source.chunk.line_end:
                    return False
                if not _text_overlaps(claim.text, source.chunk.content) or not _text_overlaps(citation.excerpt, source.chunk.content):
                    return False
        return True


def _text_overlaps(candidate: str, source: str) -> bool:
    normalized_candidate = " ".join(re.findall(r"[\w'-]+", candidate.casefold()))
    normalized_source = " ".join(re.findall(r"[\w'-]+", source.casefold()))
    if not normalized_candidate:
        return False
    if normalized_candidate in normalized_source:
        return True
    candidate_tokens = set(normalized_candidate.split())
    source_tokens = set(normalized_source.split())
    return len(candidate_tokens & source_tokens) / len(candidate_tokens) >= 0.75
