from sqlalchemy.orm import Session

from app.models.learning import Concept
from app.repositories import learning as repository
from app.schemas.learning import ConceptProgress, EvidenceSummary, LearningHome, Recommendation
from app.services.assessment import PASS_SCORE, derive_evidence_state

RECOMMENDABLE = {"developing", "uncertain"}


def _depth(concept: Concept, by_id: dict[str, Concept], seen: frozenset[str] = frozenset()) -> int:
    parents = [by_id[item] for item in concept.prerequisites if item in by_id and item not in seen]
    return 0 if not parents else 1 + max(_depth(parent, by_id, seen | {concept.id}) for parent in parents)


def learning_home(db: Session, owner_id: int) -> LearningHome:
    """Concept states from evidence, and recommendations only for concepts that are not yet demonstrated."""
    concepts = repository.list_concepts(db)
    by_id = {concept.id: concept for concept in concepts}
    evidence_by_concept = repository.evidence_by_concept(db, owner_id)
    summaries: list[ConceptProgress] = []
    candidates: list[tuple[int, float, Recommendation]] = []
    for concept in concepts:
        evidence = evidence_by_concept.get(concept.id, [])
        state, explanation = derive_evidence_state(evidence)
        summaries.append(ConceptProgress(
            id=concept.id, title=concept.title, description=concept.description, prerequisites=concept.prerequisites, domain=concept.domain,
            state=state, explanation=explanation, evidence=[EvidenceSummary.model_validate(item, from_attributes=True) for item in evidence],
        ))
        if state not in RECOMMENDABLE:
            continue
        cited = next((item for item in reversed(evidence) if item.score < PASS_SCORE), evidence[-1])
        recommendation = Recommendation(
            concept_id=concept.id, title=concept.title, reason=f"Evidence {cited.id} scored {cited.score:.0%}: {cited.explanation}",
            evidence_id=cited.id, revisit=cited.revisit or concept.revisit,
        )
        candidates.append((_depth(concept, by_id), -cited.created_at.timestamp(), recommendation))
    recommendations = [item for _depth_value, _recency, item in sorted(candidates, key=lambda entry: (entry[0], entry[1]))]
    return LearningHome(concepts=summaries, recommendations=recommendations)
