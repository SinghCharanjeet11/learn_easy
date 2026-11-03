import re

from sqlalchemy import Float, and_, bindparam, cast, func, literal_column, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.resource import EmbeddingVector, LearningResource, ResourceChunk, _PgVector
from app.services.rag.adapters import cosine_similarity

DENSE_MIN_SCORE = 0.12


def eligible_filters(owner_id: int, allowed_max_seconds: float | None) -> list:
    """Owner, active and timestamp bounds. Every candidate query (lexical, dense, chunk view) applies these first."""
    permission = and_(
        ResourceChunk.owner_id == LearningResource.owner_id,
        LearningResource.owner_id == owner_id,
        LearningResource.access_scope == "private",
    )
    filters = [permission, LearningResource.is_active.is_(True)]
    if allowed_max_seconds is not None:
        filters.append(or_(ResourceChunk.end_ts.is_(None), ResourceChunk.end_ts <= allowed_max_seconds))
    return filters


def _is_postgres(db: Session) -> bool:
    return db.bind is not None and db.bind.dialect.name == "postgresql"


def _eligible(owner_id: int, allowed_max_seconds: float | None):
    return select(ResourceChunk, LearningResource).join(LearningResource, LearningResource.id == ResourceChunk.resource_id).where(*eligible_filters(owner_id, allowed_max_seconds))


def lexical_chunk_ids(db: Session, owner_id: int, query: str, allowed_max_seconds: float | None, limit: int) -> list[int]:
    if _is_postgres(db):
        vector = func.to_tsvector(literal_column("'simple'::regconfig"), ResourceChunk.content)
        tsquery = func.plainto_tsquery(literal_column("'simple'::regconfig"), query)
        statement = (
            select(ResourceChunk.id)
            .join(LearningResource, LearningResource.id == ResourceChunk.resource_id)
            .where(*eligible_filters(owner_id, allowed_max_seconds), vector.op("@@")(tsquery))
            .order_by(func.ts_rank_cd(vector, tsquery).desc(), ResourceChunk.id)
            .limit(limit)
        )
        return list(db.scalars(statement))
    tokens = {token.casefold() for token in re.findall(r"[\w'-]+", query) if len(token) > 1}
    scored = []
    for chunk, _resource in db.execute(_eligible(owner_id, allowed_max_seconds)):
        words = set(re.findall(r"[\w'-]+", chunk.content.casefold()))
        if score := len(tokens.intersection(words)):
            scored.append((score, chunk.id))
    return [chunk_id for _score, chunk_id in sorted(scored, key=lambda item: (-item[0], item[1]))[:limit]]


def dense_chunk_ids(db: Session, owner_id: int, query_vector: list[float], model: str, allowed_max_seconds: float | None, limit: int) -> list[int]:
    if _is_postgres(db):
        dimensions = get_settings().embedding_dimensions
        query = cast(bindparam("query_vector", query_vector, type_=EmbeddingVector(dimensions)), _PgVector(dimensions))
        distance = ResourceChunk.embedding.op("<=>", return_type=Float)(query)
        statement = (
            select(ResourceChunk.id, distance.label("distance"))
            .join(LearningResource, LearningResource.id == ResourceChunk.resource_id)
            .where(*eligible_filters(owner_id, allowed_max_seconds), ResourceChunk.embedding.is_not(None), ResourceChunk.embedding_model == model)
            .order_by(distance, ResourceChunk.id)
            .limit(limit)
        )
        return [chunk_id for chunk_id, dist in db.execute(statement) if 1 - dist >= DENSE_MIN_SCORE]
    scored = []
    for chunk, _resource in db.execute(_eligible(owner_id, allowed_max_seconds)):
        if chunk.embedding is not None and chunk.embedding_model == model:
            score = cosine_similarity(query_vector, chunk.embedding)
            if score >= DENSE_MIN_SCORE:
                scored.append((score, chunk.id))
    return [chunk_id for _score, chunk_id in sorted(scored, key=lambda item: (-item[0], item[1]))[:limit]]


def chunks_by_ids(db: Session, owner_id: int, chunk_ids: list[int], allowed_max_seconds: float | None) -> dict[int, tuple[ResourceChunk, LearningResource]]:
    if not chunk_ids:
        return {}
    statement = _eligible(owner_id, allowed_max_seconds).where(ResourceChunk.id.in_(chunk_ids))
    return {chunk.id: (chunk, resource) for chunk, resource in db.execute(statement)}


def list_resource_chunks(db: Session, owner_id: int, resource_id: int, allowed_max_seconds: float | None, limit: int, offset: int) -> tuple[list[ResourceChunk], int]:
    statement = _eligible(owner_id, allowed_max_seconds).where(ResourceChunk.resource_id == resource_id)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(ResourceChunk.id).subquery())) or 0
    rows = db.execute(statement.order_by(ResourceChunk.ordinal).limit(limit).offset(offset))
    return [chunk for chunk, _resource in rows], total


def get_resource_chunk(db: Session, owner_id: int, resource_id: int, chunk_id: int, allowed_max_seconds: float | None) -> ResourceChunk | None:
    row = db.execute(_eligible(owner_id, allowed_max_seconds).where(ResourceChunk.resource_id == resource_id, ResourceChunk.id == chunk_id)).first()
    return row[0] if row else None


def list_resources(db: Session, owner_id: int, limit: int = 50, offset: int = 0) -> tuple[list[LearningResource], int]:
    statement = select(LearningResource).where(LearningResource.owner_id == owner_id)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(LearningResource.id).subquery())) or 0
    return list(db.scalars(statement.order_by(LearningResource.created_at.desc(), LearningResource.id.desc()).limit(limit).offset(offset))), total


def get_resource(db: Session, owner_id: int, resource_id: int) -> LearningResource | None:
    return db.scalar(select(LearningResource).where(LearningResource.id == resource_id, LearningResource.owner_id == owner_id))
