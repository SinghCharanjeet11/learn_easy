from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


EvidenceKind = Literal["quiz", "prediction", "teach_back", "interview"]
EvidenceState = Literal["demonstrated", "developing", "not_assessed", "uncertain"]


class EvidenceCreate(BaseModel):
    concept_id: str = Field(min_length=1, max_length=80)
    kind: EvidenceKind
    response: str = Field(min_length=1, max_length=10_000)
    revisit: dict | None = None
    assessment_id: int | None = None
    is_correct: bool | None = None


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
    mode: Literal["demo", "live"] = "demo"


class AssessmentCard(BaseModel):
    id: int
    concept_id: str
    kind: str
    prompt: str
    rubric: dict


class LearningHome(BaseModel):
    concepts: list[ConceptProgress]
    recommendations: list[Recommendation]
    mode: Literal["demo"] = "demo"


class RecentLearningSession(BaseModel):
    id: int
    target_role: str
    status: str
    created_at: datetime
    mode: Literal["demo", "live"]


class InterviewStart(BaseModel):
    target_role: str = Field(min_length=2, max_length=160)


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
    status: str
    questions: list[dict]
    answers: list[dict]
    scorecard: dict
    mode: Literal["demo", "live"]


class MisconceptionFollowup(BaseModel):
    concept_id: str
    misconception: str
    follow_up: str
