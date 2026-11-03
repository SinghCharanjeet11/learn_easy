from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, JSON, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CodeLabRun(Base):
    """An executed lab program and its authoritative event trace (used to judge predictions)."""

    __tablename__ = "code_lab_runs"
    __table_args__ = (Index("ix_code_lab_runs_owner_created", "owner_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    module_id: Mapped[str] = mapped_column(String(40), nullable=False)
    program: Mapped[dict] = mapped_column(JSON, nullable=False)
    events: Mapped[list[dict]] = mapped_column(JSON, nullable=False)
    final_state: Mapped[dict] = mapped_column(JSON, nullable=False)
    events_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    has_error: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class CodeLabPrediction(Base):
    __tablename__ = "code_lab_predictions"
    __table_args__ = (UniqueConstraint("run_id", "seq", name="uq_code_lab_predictions_run_seq"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("code_lab_runs.id", ondelete="CASCADE"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    predicted_type: Mapped[str] = mapped_column(String(40), nullable=False)
    correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    attempt_id: Mapped[int | None] = mapped_column(ForeignKey("assessment_attempts.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
