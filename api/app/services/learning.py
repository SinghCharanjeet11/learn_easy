import re
from typing import Protocol

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.learning import Assessment, AssessmentAttempt, Concept, InterviewSession, LearningEvidence
from app.schemas.learning import AssessmentResult, ConceptProgress, EvidenceCreate, EvidenceSummary, InterviewQuestionSet, LearningHome, Recommendation, TeachBackEvaluation


class TeachBackEvaluator(Protocol):
    mode: str

    def evaluate(self, response: str, rubric: dict) -> tuple[float, str]: ...


class DemoRubricEvaluator:
    mode = "demo"

    def evaluate(self, response: str, rubric: dict) -> tuple[float, str]:
        keywords = [str(word).casefold() for word in rubric.get("keywords", [])]
        text = response.casefold()
        matched = [word for word in keywords if word in text]
        score = len(matched) / max(len(keywords), 1)
        return score, f"Deterministic rubric check: {len(matched)} of {len(keywords)} rubric terms were present."


class OpenAICompatibleRubricEvaluator:
    mode = "live"

    def __init__(self, endpoint: str, api_key: str, model: str):
        self.endpoint, self.api_key, self.model = endpoint, api_key, model

    def evaluate(self, response: str, rubric: dict) -> tuple[float, str]:
        prompt = f"Evaluate this learner explanation only against the rubric. Return JSON with score from 0 to 1 and concise feedback. Rubric: {rubric}\nResponse: {response}"
        with httpx.Client(timeout=45) as client:
            result = client.post(self.endpoint, headers={"Authorization": f"Bearer {self.api_key}"}, json={"model": self.model, "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}})
            result.raise_for_status()
            data = result.json()["choices"][0]["message"]["content"]
        import json
        parsed = TeachBackEvaluation.model_validate(json.loads(data))
        return parsed.score, parsed.feedback


def teach_back_evaluator() -> TeachBackEvaluator:
    settings = get_settings()
    if settings.refinement_api_url and settings.refinement_api_key:
        return OpenAICompatibleRubricEvaluator(settings.refinement_api_url, settings.refinement_api_key, settings.refinement_model)
    return DemoRubricEvaluator()


def derive_evidence_state(evidence: list[LearningEvidence]) -> tuple[str, str]:
    if not evidence:
        return "not_assessed", "No quiz, prediction, teach-back, or interview evidence has been recorded."
    if len(evidence) == 1 and evidence[0].score < 0.7:
        return "uncertain", "One weak signal is not enough to establish understanding; try a different assessment."
    strong = [item for item in evidence if item.score >= 0.7]
    strong_kinds = {item.kind for item in strong}
    if len(strong_kinds) >= 2 and sum(item.score for item in strong) / len(strong) >= 0.75:
        return "demonstrated", "At least two distinct assessment types independently met the 0.7 quality threshold."
    if not strong and max(item.score for item in evidence) < 0.4:
        return "uncertain", "The available evidence is weak or conflicting; repeat with a targeted follow-up."
    return "developing", f"{len(strong_kinds)} assessment type(s) met the quality threshold; more independent evidence is needed."


def _concept(db: Session, concept_id: str) -> Concept | None:
    return db.get(Concept, concept_id)


def _evidence_for(db: Session, owner_id: int, concept_id: str) -> list[LearningEvidence]:
    return list(db.scalars(select(LearningEvidence).where(LearningEvidence.owner_id == owner_id, LearningEvidence.concept_id == concept_id).order_by(LearningEvidence.created_at)))


def _record(db: Session, owner_id: int, concept: Concept, kind: str, response: str, score: float, feedback: str, revisit: dict | None, attempt_id: int | None) -> LearningEvidence:
    evidence = LearningEvidence(owner_id=owner_id, concept_id=concept.id, attempt_id=attempt_id, kind=kind, score=score, state="developing", explanation=feedback, revisit=revisit or concept.revisit)
    db.add(evidence); db.flush()
    current = _evidence_for(db, owner_id, concept.id)
    state, reason = derive_evidence_state(current)
    for item in current:
        item.state = state
    evidence.explanation = f"{feedback} {reason}"
    db.commit(); db.refresh(evidence)
    return evidence


def _result(attempt: AssessmentAttempt, evidence: LearningEvidence, mode: str = "demo") -> AssessmentResult:
    return AssessmentResult(attempt_id=attempt.id, concept_id=attempt.concept_id, kind=attempt.kind, score=attempt.score, feedback=attempt.feedback, evidence_state=evidence.state, mode=mode)


def submit_evidence(db: Session, owner_id: int, payload: EvidenceCreate) -> AssessmentResult:
    concept = _concept(db, payload.concept_id)
    if concept is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Concept not found")
    assessment = db.get(Assessment, payload.assessment_id) if payload.assessment_id else None
    if payload.assessment_id and assessment is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Assessment not found")
    if assessment is not None and assessment.concept_id != concept.id:
        from fastapi import HTTPException
        raise HTTPException(status_code=422, detail="Assessment does not belong to this concept")
    evaluator: TeachBackEvaluator = teach_back_evaluator() if payload.kind == "teach_back" else DemoRubricEvaluator()
    if payload.kind == "prediction" and payload.is_correct is not None:
        score = 1.0 if payload.is_correct else 0.0
        feedback = "Prediction matched the authoritative Code Lab event." if payload.is_correct else "Prediction differed from the authoritative Code Lab event."
    else:
        deterministic_score, deterministic_feedback = DemoRubricEvaluator().evaluate(payload.response, concept.rubric)
        if payload.kind == "teach_back" and evaluator.mode == "live":
            try:
                model_score, model_feedback = evaluator.evaluate(payload.response, concept.rubric)
                score = 0.6 * model_score + 0.4 * deterministic_score
                feedback = f"LLM rubric + deterministic keyword check. {model_feedback} {deterministic_feedback}"
            except (httpx.HTTPError, ValueError, KeyError, TypeError):
                score, feedback = deterministic_score, f"LLM evaluator unavailable; used demo rubric fallback. {deterministic_feedback}"
                evaluator = DemoRubricEvaluator()
        else:
            score, feedback = deterministic_score, deterministic_feedback
    attempt = AssessmentAttempt(owner_id=owner_id, assessment_id=assessment.id if assessment else None, concept_id=concept.id, kind=payload.kind, response=payload.response, score=score, feedback=feedback)
    db.add(attempt); db.flush()
    evidence = _record(db, owner_id, concept, payload.kind, payload.response, score, feedback, payload.revisit, attempt.id)
    return _result(attempt, evidence, evaluator.mode)


def learning_home(db: Session, owner_id: int) -> LearningHome:
    concepts = list(db.scalars(select(Concept).order_by(Concept.title)))
    summaries: list[ConceptProgress] = []
    recommendations: list[Recommendation] = []
    for concept in concepts:
        evidence = _evidence_for(db, owner_id, concept.id)
        state, explanation = derive_evidence_state(evidence)
        summaries.append(ConceptProgress(id=concept.id, title=concept.title, description=concept.description, prerequisites=concept.prerequisites, state=state, explanation=explanation, evidence=[EvidenceSummary.model_validate(item, from_attributes=True) for item in evidence]))
        weak = next((item for item in evidence if item.score < 0.7), None)
        if weak is not None:
            recommendations.append(Recommendation(concept_id=concept.id, title=concept.title, reason=f"Evidence {weak.id} scored {weak.score:.0%}: {weak.explanation}", evidence_id=weak.id, revisit=weak.revisit or concept.revisit))
    return LearningHome(concepts=summaries, recommendations=recommendations)


def assessments(db: Session) -> list[Assessment]:
    return list(db.scalars(select(Assessment).order_by(Assessment.id)))


def recent_interviews(db: Session, owner_id: int, limit: int = 5) -> list[InterviewSession]:
    return list(db.scalars(
        select(InterviewSession)
        .where(InterviewSession.owner_id == owner_id)
        .order_by(InterviewSession.created_at.desc(), InterviewSession.id.desc())
        .limit(limit)
    ))


class InterviewQuestionProvider(Protocol):
    mode: str

    def generate(self, target_role: str, concepts: list[Concept]) -> list[dict]: ...


class DemoInterviewQuestionProvider:
    mode = "demo"

    def generate(self, target_role: str, concepts: list[Concept]) -> list[dict]:
        return [{"concept_id": concept.id, "prompt": f"For a {target_role} role, explain {concept.title.lower()} and describe one trade-off or edge case."} for concept in concepts[:3]]


class OpenAICompatibleInterviewQuestionProvider:
    mode = "live"

    def __init__(self, endpoint: str, api_key: str, model: str):
        self.endpoint, self.api_key, self.model = endpoint, api_key, model

    def generate(self, target_role: str, concepts: list[Concept]) -> list[dict]:
        import json
        allowed = [{"id": concept.id, "title": concept.title, "description": concept.description} for concept in concepts]
        prompt = f"Create three short interview practice questions for target role {target_role!r}. Use only the exact concept IDs in this list. Return JSON {{\"questions\":[{{\"concept_id\":\"...\",\"prompt\":\"...\"}}]}}. Concepts: {json.dumps(allowed)}"
        with httpx.Client(timeout=45) as client:
            response = client.post(self.endpoint, headers={"Authorization": f"Bearer {self.api_key}"}, json={"model": self.model, "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}})
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"]
        parsed = InterviewQuestionSet.model_validate(json.loads(content))
        allowed_ids = {concept.id for concept in concepts}
        if any(question.concept_id not in allowed_ids for question in parsed.questions):
            raise ValueError("Interview generator returned an unknown concept")
        return [question.model_dump() for question in parsed.questions]


def interview_question_provider() -> InterviewQuestionProvider:
    settings = get_settings()
    if settings.refinement_api_url and settings.refinement_api_key:
        return OpenAICompatibleInterviewQuestionProvider(settings.refinement_api_url, settings.refinement_api_key, settings.refinement_model)
    return DemoInterviewQuestionProvider()


def start_interview(db: Session, owner_id: int, target_role: str) -> InterviewSession:
    concepts = list(db.scalars(select(Concept).where(Concept.id.like("ll-%")).order_by(Concept.id)))
    provider = interview_question_provider()
    try:
        questions = provider.generate(target_role, concepts)
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        provider = DemoInterviewQuestionProvider()
        questions = provider.generate(target_role, concepts)
    session = InterviewSession(owner_id=owner_id, target_role=target_role, questions=questions, answers=[], scorecard={}, status="in_progress", mode=provider.mode)
    db.add(session); db.commit(); db.refresh(session)
    return session


def answer_interview(db: Session, owner_id: int, session_id: int, question_index: int, response: str) -> InterviewSession:
    from fastapi import HTTPException
    session = db.scalar(select(InterviewSession).where(InterviewSession.id == session_id, InterviewSession.owner_id == owner_id))
    if session is None:
        raise HTTPException(status_code=404, detail="Interview session not found")
    if session.status != "in_progress" or question_index >= len(session.questions):
        raise HTTPException(status_code=409, detail="Interview question is not available")
    if question_index != len(session.answers):
        raise HTTPException(status_code=409, detail="Answer interview questions in order")
    question = session.questions[question_index]
    concept = db.get(Concept, question["concept_id"])
    if concept is None:
        raise HTTPException(status_code=404, detail="Interview concept not found")
    keywords = [str(word).casefold() for word in concept.rubric.get("keywords", [])]
    text = response.casefold()
    correct = sum(1 for word in keywords if word in text) / max(len(keywords), 1)
    clarity = 1.0 if 30 <= len(response.split()) <= 220 else 0.4
    depth = min(1.0, len(set(word for word in keywords if word in text)) / 2)
    dimensions = {"correctness": round(correct, 2), "clarity": clarity, "depth": round(depth, 2)}
    answers = list(session.answers)
    answers.append({"question_index": question_index, "concept_id": concept.id, "response": response, "scorecard": dimensions})
    session.answers = answers
    overall = sum(dimensions.values()) / len(dimensions)
    score_keys = ("correctness", "clarity", "depth")
    aggregate = {key: round(sum(item["scorecard"][key] for item in answers) / len(answers), 2) for key in score_keys}
    weak_concepts = sorted({item["concept_id"] for item in answers if sum(item["scorecard"].values()) / len(item["scorecard"]) < 0.7})
    session.scorecard = {"dimensions": aggregate, "weak_concepts": weak_concepts, "notice": "Practice feedback, not an objective credential."}
    feedback = f"Practice score: correctness {correct:.0%}, clarity {clarity:.0%}, depth {depth:.0%}. This is not an objective credential."
    attempt = AssessmentAttempt(owner_id=owner_id, concept_id=concept.id, kind="interview", response=response, score=overall, feedback=feedback)
    db.add(attempt); db.flush()
    _record(db, owner_id, concept, "interview", response, overall, feedback, concept.revisit, attempt.id)
    has_followup = any(item.get("follow_up_for") == concept.id for item in session.questions)
    if overall < 0.7 and not has_followup and len(session.questions) < 6:
        questions = list(session.questions)
        questions.append({"concept_id": concept.id, "follow_up_for": concept.id, "prompt": f"Follow-up: Walk through a concrete edge case for {concept.title.lower()} and explain how you would check it."})
        session.questions = questions
    if len(answers) >= len(session.questions):
        session.status = "completed"
    db.commit(); db.refresh(session)
    return session


MISCONCEPTIONS = {
    "ll-insertion": ("Insertion always changes the head.", "Predict which two links change when inserting after the head."),
    "ll-deletion": ("Deleting a node only removes its memory.", "Trace the predecessor link after deleting a middle node."),
    "ll-reversal": ("Reversal changes values but keeps all links.", "Follow the next pointer before and after each link reversal."),
    "ll-traversal-complexity": ("Linked list access by index is constant time.", "Count how many next links must be followed to reach an index."),
}


def misconception_followup(concept_id: str) -> dict | None:
    item = MISCONCEPTIONS.get(concept_id)
    return {"concept_id": concept_id, "misconception": item[0], "follow_up": item[1]} if item else None
