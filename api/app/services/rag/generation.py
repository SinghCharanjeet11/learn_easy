import logging
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.errors import ProviderError
from app.modules.tutor.prompt import build_grounded_messages
from app.modules.tutor.schemas import GeneratedAnswer
from app.schemas.resources import GroundedAnswerResponse, GroundedClaimResponse
from app.services.providers.llm import ChatClient, chat_client
from app.services.rag.retrieval import AnswerGenerator, CitationVerifier, DemoExtractiveGenerator, RetrievedEvidence, retrieve_resources

logger = logging.getLogger("learneasy.rag")
INSUFFICIENT_EVIDENCE = "I don't have enough evidence in your learning resources to answer that."


class LLMGroundedGenerator:
    """Live grounded generation. Citations are built only from retrieved evidence, by chunk id."""

    mode = "live"

    def __init__(self, client: ChatClient, context: dict | None = None):
        self.client, self.context = client, context

    def generate(self, query: str, evidence: Sequence[RetrievedEvidence]) -> list[GroundedClaimResponse]:
        excerpts = [{"chunk_id": item.chunk.id, "source_type": item.chunk.source_type, "content": item.chunk.content} for item in evidence]
        answer = self.client.complete_json(build_grounded_messages(query, excerpts, self.context), GeneratedAnswer)
        if answer.insufficient_evidence:
            return []
        by_id = {item.chunk.id: item for item in evidence}
        claims: list[GroundedClaimResponse] = []
        for claim in answer.claims:
            citations = []
            for cited in claim.citations:
                source = by_id.get(cited.chunk_id)
                if source is None:  # cited something that was not retrieved → whole answer rejected by the verifier
                    return [GroundedClaimResponse(text=claim.text, citations=[])]
                citations.append(source.citation(cited.quote))
            claims.append(GroundedClaimResponse(text=claim.text, citations=citations))
        return claims


@dataclass(frozen=True)
class GroundedResult:
    response: GroundedAnswerResponse
    notice: str | None = None


def grounded_answer(
    db: Session,
    owner_id: int,
    query: str,
    allowed_max_seconds: float | None,
    top_k: int,
    *,
    context: dict | None = None,
    generator: AnswerGenerator | None = None,
    verifier: CitationVerifier | None = None,
) -> GroundedResult:
    evidence = retrieve_resources(db, owner_id, query, allowed_max_seconds, top_k)
    if generator is None:
        client = chat_client("tutor")
        generator = LLMGroundedGenerator(client, context) if client else DemoExtractiveGenerator()
    notice = None
    try:
        claims = generator.generate(query, evidence) if evidence else []
    except ProviderError as error:
        logger.info("provider_fallback capability=tutor reason=%s", error.message)
        generator = DemoExtractiveGenerator()
        claims = generator.generate(query, evidence)
        notice = "The AI provider was unavailable, so this answer was extracted directly from your resources."
    mode = generator.mode
    if not (verifier or CitationVerifier()).verify(claims, evidence, mode=mode):
        if claims:
            logger.info("citation_rejected mode=%s", mode)
        return GroundedResult(GroundedAnswerResponse(answer=INSUFFICIENT_EVIDENCE, claims=[], insufficient_evidence=True, mode=mode, notice=notice), notice)
    return GroundedResult(GroundedAnswerResponse(answer=" ".join(claim.text for claim in claims), claims=claims, insufficient_evidence=False, mode=mode, notice=notice), notice)


def answer_from_resources(db: Session, owner_id: int, query: str, allowed_max_seconds: float | None, top_k: int, **kwargs) -> GroundedAnswerResponse:
    return grounded_answer(db, owner_id, query, allowed_max_seconds, top_k, **kwargs).response
