"""Import every model module so Base.metadata is complete for Alembic, tests and create_all."""
from app.models import ai_notes, code_lab, learning, note, operations, resource, tutor, user  # noqa: F401
