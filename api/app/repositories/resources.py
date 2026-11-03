from sqlalchemy import and_, func, literal_column, or_, select
from sqlalchemy.orm import Session
import re

from app.models.resource import LearningResource, ResourceChunk


def eligible_filters(owner_id: int, allowed_max_seconds: float | None) -> list:
    permission = and_(
        ResourceChunk.owner_id == LearningResource.owner_id,
        LearningResource.owner_id == owner_id,
    )
    filters = [permission, LearningResource.is_active.is_(True)]
    if allowed_max_seconds is not None:
        filters.append(or_(ResourceChunk.end_ts.is_(None), ResourceChunk.end_ts <= allowed_max_seconds))
    return filters


def eligible_chunks(db: Session, owner_id: int, allowed_max_seconds: float | None) -> list[tuple[ResourceChunk, LearningResource]]:
    statement = (
        select(ResourceChunk, LearningResource)
        .join(LearningResource, LearningResource.id == ResourceChunk.resource_id)
        .where(*eligible_filters(owner_id, allowed_max_seconds))
        .order_by(ResourceChunk.id)
    )
    return [(chunk, resource) for chunk, resource in db.execute(statement)]


def lexical_chunk_ids(
    db: Session,
    owner_id: int,
    query: str,
    allowed_max_seconds: float | None,
    eligible: list[tuple[ResourceChunk, LearningResource]],
) -> list[int]:
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        vector = func.to_tsvector(literal_column("'simple'::regconfig"), ResourceChunk.content)
        tsquery = func.plainto_tsquery(literal_column("'simple'::regconfig"), query)
        score = func.ts_rank_cd(vector, tsquery)
        statement = (
            select(ResourceChunk.id)
            .join(LearningResource, LearningResource.id == ResourceChunk.resource_id)
            .where(*eligible_filters(owner_id, allowed_max_seconds), vector.op("@@")(tsquery))
            .order_by(score.desc(), ResourceChunk.id)
        )
        return list(db.scalars(statement))

    tokens = {token.casefold() for token in re.findall(r"[\w'-]+", query) if len(token) > 1}
    scored = []
    for chunk, _resource in eligible:
        words = set(re.findall(r"[\w'-]+", chunk.content.casefold()))
        score = len(tokens.intersection(words))
        if score:
            scored.append((score, chunk.id))
    return [chunk_id for _score, chunk_id in sorted(scored, key=lambda item: (-item[0], item[1]))]


def list_resources(db: Session, owner_id: int) -> list[LearningResource]:
    statement = select(LearningResource).where(LearningResource.owner_id == owner_id).order_by(LearningResource.created_at.desc())
    return list(db.scalars(statement))


def get_resource(db: Session, owner_id: int, resource_id: int) -> LearningResource | None:
    return db.scalar(select(LearningResource).where(LearningResource.id == resource_id, LearningResource.owner_id == owner_id))
