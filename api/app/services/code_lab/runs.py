"""Persist lab runs and judge predictions against the stored, authoritative event trace (BR-013)."""
import hashlib
import json

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Duplicate, NotFound, SemanticValidation
from app.models.code_lab import CodeLabPrediction, CodeLabRun
from app.services import assessment
from app.services.code_lab.registry import MODULES


def execute(db: Session, owner_id: int, module_id: str, program: BaseModel) -> tuple[CodeLabRun, list, BaseModel]:
    spec = MODULES[module_id]
    events, final_state = spec.run(program)
    event_dicts = [event.model_dump() for event in events]
    run = CodeLabRun(
        owner_id=owner_id, module_id=module_id, program=program.model_dump(), events=event_dicts,
        final_state=final_state.model_dump(), events_sha256=hashlib.sha256(json.dumps(event_dicts, sort_keys=True).encode()).hexdigest(),
        has_error=any(event.type == "error" for event in events),
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run, events, final_state


def require_run(db: Session, owner_id: int, run_id: int) -> CodeLabRun:
    run = db.scalar(select(CodeLabRun).where(CodeLabRun.id == run_id, CodeLabRun.owner_id == owner_id))
    if run is None:
        raise NotFound("Code Lab run not found")
    return run


def list_runs(db: Session, owner_id: int, module_id: str | None, limit: int, offset: int) -> tuple[list[CodeLabRun], int]:
    statement = select(CodeLabRun).where(CodeLabRun.owner_id == owner_id)
    if module_id:
        statement = statement.where(CodeLabRun.module_id == module_id)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(CodeLabRun.id).subquery())) or 0
    return list(db.scalars(statement.order_by(CodeLabRun.created_at.desc(), CodeLabRun.id.desc()).limit(limit).offset(offset))), total


def predict(db: Session, owner_id: int, run_id: int, seq: int, predicted_type: str) -> tuple[CodeLabPrediction, dict, str, str]:
    run = require_run(db, owner_id, run_id)
    spec = MODULES[run.module_id]
    if predicted_type not in spec.event_types:
        raise SemanticValidation(f"predicted_type must be one of: {', '.join(spec.event_types)}")
    if seq >= len(run.events):
        raise SemanticValidation("seq is outside this run's events")
    event = run.events[seq]
    if event["type"] == "error":
        raise SemanticValidation("Error events cannot be predicted")
    if db.scalar(select(CodeLabPrediction.id).where(CodeLabPrediction.run_id == run.id, CodeLabPrediction.seq == seq)) is not None:
        raise Duplicate("This step was already predicted")
    op_name = next((op["op"] for op in run.program["ops"] if op["op_id"] == event["op_id"]), None)
    concept_id = spec.op_concepts.get(op_name or "", next(iter(spec.op_concepts.values())))
    correct = predicted_type == event["type"]
    feedback = f"Predicted {predicted_type}; the authoritative event was {event['type']}."
    attempt, evidence = assessment.record_attempt(db, owner_id, concept_id, "prediction", f"{predicted_type} → {event['type']}", 1.0 if correct else 0.0, feedback, None)
    prediction = CodeLabPrediction(run_id=run.id, owner_id=owner_id, seq=seq, predicted_type=predicted_type, correct=correct, attempt_id=attempt.id)
    db.add(prediction)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise Duplicate("This step was already predicted") from error
    return prediction, event, concept_id, evidence.state
