from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.resource import LearningResource, ResourceChunk, ResourceIndexJob
from app.services.jobs import register
from app.services.rag.adapters import default_embedder


@register("resource_index")
def handle(db: Session, job: ResourceIndexJob) -> None:
    """Embed a resource's chunks with the current model; lexical search works while this runs."""
    resource = db.get(LearningResource, job.resource_id)
    if resource is None or resource.owner_id != job.owner_id:
        raise ValueError("Resource not found")
    embedder = default_embedder()
    chunks = list(db.scalars(select(ResourceChunk).where(ResourceChunk.resource_id == resource.id).order_by(ResourceChunk.ordinal)))
    pending = [chunk for chunk in chunks if chunk.embedding is None or chunk.embedding_model != embedder.model]
    for start in range(0, len(pending), 64):
        batch = pending[start:start + 64]
        for chunk, vector in zip(batch, embedder.embed_many([chunk.content for chunk in batch]), strict=True):
            chunk.embedding, chunk.embedding_model = vector, embedder.model
        db.flush()
    resource.status = "ready"
    job.status, job.embedding_model, job.error = "completed", embedder.model, None
