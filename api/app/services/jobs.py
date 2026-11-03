"""Durable background jobs stored in PostgreSQL.

API routes enqueue a row (status `pending`). Execution happens either inline after the response
(JOBS_INLINE=true, for local development and tests) or in `python -m app.workers.run`, which claims
rows with FOR UPDATE SKIP LOCKED so several workers never process the same job.
"""
import logging
import random
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

from fastapi import BackgroundTasks
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ProviderError
from app.db.session import SessionLocal
from app.models.ai_notes import RefinementJob, TranscriptionJob
from app.models.resource import ResourceIndexJob

logger = logging.getLogger("learneasy.jobs")
JOB_MODELS = {"transcription": TranscriptionJob, "refinement": RefinementJob, "resource_index": ResourceIndexJob}
TERMINAL = {"completed", "failed", "stale"}
Handler = Callable[[Session, object], None]
_handlers: dict[str, Handler] = {}


def register(kind: str) -> Callable[[Handler], Handler]:
    def decorator(handler: Handler) -> Handler:
        _handlers[kind] = handler
        return handler
    return decorator


def _now() -> datetime:
    return datetime.now(timezone.utc)


def schedule(background_tasks: BackgroundTasks, kind: str, job_id: int) -> None:
    if get_settings().jobs_inline:
        background_tasks.add_task(process_job, kind, job_id)


def _finish_hook(kind: str, job) -> None:
    if kind == "transcription" and job.status in TERMINAL and not get_settings().transcription_retain_audio:
        job.audio_data = None


def process_job(kind: str, job_id: int, *, session_factory=None) -> None:
    """Run one job if it is still pending; classify failures as retryable or terminal."""
    _load_handlers()
    model = JOB_MODELS[kind]
    with (session_factory or SessionLocal)() as db:
        job = db.scalar(select(model).where(model.id == job_id).with_for_update())
        if job is None or job.status != "pending":
            return
        job.status, job.attempts = "running", job.attempts + 1
        job.lease_expires_at = _now() + timedelta(seconds=get_settings().job_lease_seconds)
        db.commit()
        logger.info("job_claimed kind=%s job_id=%s attempt=%s", kind, job_id, job.attempts)
        try:
            _handlers[kind](db, job)
        except ProviderError as error:
            db.rollback()
            job = db.get(model, job_id)
            if error.transient and job.attempts < job.max_attempts:
                delay = (2 ** job.attempts) * 5 + random.uniform(0, 2)
                job.status, job.available_at, job.error = "pending", _now() + timedelta(seconds=delay), error.message[:500]
                logger.info("job_retry kind=%s job_id=%s attempt=%s", kind, job_id, job.attempts)
            else:
                job.status, job.error = "failed", error.message[:500]
                logger.info("job_failed kind=%s job_id=%s attempt=%s", kind, job_id, job.attempts)
        except ValueError as error:
            db.rollback()
            job = db.get(model, job_id)
            job.status, job.error = "failed", str(error)[:500]
        job.lease_expires_at = None
        _finish_hook(kind, job)
        db.commit()
        if job.status in TERMINAL:
            logger.info("job_finished kind=%s job_id=%s status=%s", kind, job_id, job.status)


def claim_next(db: Session, kind: str) -> int | None:
    model = JOB_MODELS[kind]
    candidate = db.scalar(
        select(model.id).where(model.status == "pending", model.available_at <= _now())
        .order_by(model.available_at, model.id).limit(1).with_for_update(skip_locked=True)
    )
    db.rollback()
    return candidate


def run_due_jobs(session_factory=None) -> int:
    """One worker iteration: process every due job of every kind. Returns jobs processed."""
    processed = 0
    factory = session_factory or SessionLocal
    for kind in JOB_MODELS:
        while True:
            with factory() as db:
                job_id = claim_next(db, kind)
            if job_id is None:
                break
            process_job(kind, job_id, session_factory=factory)
            processed += 1
    return processed


def reap_expired_leases(db: Session) -> int:
    """Re-queue jobs whose worker died while running; fail them once attempts are exhausted."""
    count = 0
    for kind, model in JOB_MODELS.items():
        expired = db.scalars(select(model).where(model.status == "running", model.lease_expires_at < _now())).all()
        for job in expired:
            job.status = "pending" if job.attempts < job.max_attempts else "failed"
            job.error = None if job.status == "pending" else "Job lease expired too many times"
            job.lease_expires_at, job.available_at = None, _now()
            _finish_hook(kind, job)
            count += 1
    db.commit()
    return count


def purge_retained_data(db: Session) -> None:
    from sqlalchemy import delete

    from app.core.rate_limit import purge_expired_buckets
    from app.models.operations import RevokedToken

    settings = get_settings()
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at < _now()))
    purge_expired_buckets(db)
    if settings.transcription_retain_audio:
        cutoff = _now() - timedelta(days=settings.transcription_audio_retention_days)
        db.execute(update(TranscriptionJob).where(TranscriptionJob.created_at < cutoff).values(audio_data=None))
    job_cutoff = _now() - timedelta(days=settings.job_retention_days)
    for model in JOB_MODELS.values():
        db.execute(delete(model).where(model.status.in_(TERMINAL), model.updated_at < job_cutoff))
    db.commit()


def _load_handlers() -> None:
    if not _handlers:
        from app.services import refinement, resource_index, transcription  # noqa: F401  (register handlers)
