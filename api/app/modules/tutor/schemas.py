"""Contracts for grounded tutor generation and tutor sessions."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.modes import ProviderMode
from app.schemas.resources import GroundedClaimResponse


class GeneratedCitation(BaseModel):
    chunk_id: int
    quote: str = Field(min_length=8, max_length=400)


class GeneratedClaim(BaseModel):
    text: str = Field(min_length=1, max_length=800)
    citations: list[GeneratedCitation] = Field(min_length=1, max_length=4)


class GeneratedAnswer(BaseModel):
    """What a live model must return. Validated before any citation is built (BR-009)."""

    claims: list[GeneratedClaim] = Field(default_factory=list, max_length=8)
    insufficient_evidence: bool = False


class TutorContext(BaseModel):
    kind: Literal["none", "brain_region", "code_lab_step"] = "none"
    region_id: str | None = Field(default=None, max_length=40, pattern=r"^[a-z][a-z0-9_-]*$")
    run_id: int | None = None
    seq: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def matches_kind(self):
        if self.kind == "brain_region" and not self.region_id:
            raise ValueError("brain_region context requires region_id")
        if self.kind == "code_lab_step" and (self.run_id is None or self.seq is None):
            raise ValueError("code_lab_step context requires run_id and seq")
        return self


class TutorSessionCreate(BaseModel):
    title: str | None = Field(default=None, max_length=160)
    context: TutorContext = Field(default_factory=TutorContext)


class TutorMessageCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    allowed_max_seconds: float | None = Field(default=None, ge=0)
    top_k: int = Field(default=8, ge=1, le=30)


class TutorMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: Literal["learner", "tutor"]
    text: str
    claims: list[GroundedClaimResponse]
    insufficient_evidence: bool
    mode: ProviderMode
    allowed_max_seconds: float | None
    created_at: datetime


class TutorSessionSummary(BaseModel):
    id: int
    title: str
    context: TutorContext
    message_count: int
    created_at: datetime
    updated_at: datetime


class TutorSessionDetail(BaseModel):
    session: TutorSessionSummary
    messages: list[TutorMessageResponse]


class TutorExchange(BaseModel):
    learner_message: TutorMessageResponse
    tutor_message: TutorMessageResponse
