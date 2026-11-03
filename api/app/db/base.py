from sqlalchemy.orm import DeclarativeBase

# Expression (full-text) and pgvector indexes are created by migrations; Alembic cannot compare them.
MIGRATION_MANAGED_INDEXES = frozenset({"ix_notes_search", "ix_resource_chunks_search", "ix_resource_chunks_embedding"})


class Base(DeclarativeBase):
    pass


def include_object(obj, name, type_, reflected, compare_to) -> bool:
    """Alembic hook: skip indexes that only migrations manage."""
    del obj, reflected, compare_to
    return not (type_ == "index" and name in MIGRATION_MANAGED_INDEXES)
