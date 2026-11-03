from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.modes import ProviderMode


EvidenceKind = Literal["quiz", "prediction", "teach_back", "interview"]
EvidenceState = Literal["demonstrated", "developing", "not_assessed", "uncertain"]


class EvidenceCreate(BaseModel):
    """Public evidence: quizzes and teach-backs. Predictions, spatial answers and interviews have their own
    server-judged endpoints, so no client can assert a score."""

    model_config = ConfigDict(extra="forbid")

    concept_id: str = Field(min_length=1, max_length=80)
    kind: Literal["quiz", "teach_back"]
    response: str = Field(min_length=1, max_length=10_000)
    revisit: dict | None = None
    assessment_id: int | None = None


class SpatialAnswer(BaseModel):
    target_region_id: str = Field(min_length=1, max_length=40)
    chosen_region_id: str = Field(min_length=1, max_length=40)


class TeachBackEvaluation(BaseModel):
    score: float = Field(ge=0, le=1)
    feedback: str = Field(min_length=1, max_length=1000)


class EvidenceSummary(BaseModel):
    id: int
    kind: EvidenceKind
    score: float
    state: EvidenceState
    explanation: str
    revisit: dict
    created_at: datetime


class ConceptProgress(BaseModel):
    id: str
    title: str
    description: str
    prerequisites: list[str]
    domain: str = "general"
    state: EvidenceState
    explanation: str
    evidence: list[EvidenceSummary]


class Recommendation(BaseModel):
    concept_id: str
    title: str
    reason: str
    evidence_id: int
    revisit: dict


class AssessmentResult(BaseModel):
    attempt_id: int
    concept_id: str
    kind: EvidenceKind
    score: float
    feedback: str
    evidence_state: EvidenceState
    mode: ProviderMode = "demo"


class AssessmentCard(BaseModel):
    id: int
    concept_id: str
    kind: str
    prompt: str
    rubric: dict


class LearningHome(BaseModel):
    concepts: list[ConceptProgress]
    recommendations: list[Recommendation]
    mode: ProviderMode = "demo"


class RecentLearningSession(BaseModel):
    id: int
    target_role: str
    status: str
    created_at: datetime
    mode: ProviderMode


class InterviewStart(BaseModel):
    target_role: str = Field(min_length=2, max_length=160)
    domains: list[str] | None = Field(default=None, max_length=5)


class InterviewAnswer(BaseModel):
    question_index: int = Field(ge=0, le=20)
    response: str = Field(min_length=1, max_length=10_000)


class InterviewQuestion(BaseModel):
    concept_id: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=10, max_length=600)


class InterviewQuestionSet(BaseModel):
    questions: list[InterviewQuestion] = Field(min_length=1, max_length=5)


class InterviewSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    target_role: str
    domains: list[str] = []
    status: str
    questions: list[dict]
    answers: list[dict]
    scorecard: dict
    mode: ProviderMode
    created_at: datetime


class MisconceptionFollowup(BaseModel):
    concept_id: str
    misconception: str
    follow_up: str
