from sqlalchemy import String, cast, func, literal_column, or_, select
from sqlalchemy.orm import Session, selectinload, with_loader_criteria

from app.models.note import Folder, Note, NoteRevision, Tag, note_tags


def _owned_notes(owner_id: int):
    return select(Note).where(Note.owner_id == owner_id).options(
        selectinload(Note.tags), with_loader_criteria(Tag, Tag.owner_id == owner_id)
    )


def get_note(db: Session, owner_id: int, note_id: int) -> Note | None:
    return db.scalar(_owned_notes(owner_id).where(Note.id == note_id).execution_options(populate_existing=True))


def get_note_for_update(db: Session, owner_id: int, note_id: int) -> Note | None:
    return db.scalar(_owned_notes(owner_id).where(Note.id == note_id).with_for_update())


def _filtered(db: Session, owner_id: int, query: str | None, folder_id: int | None, tag_id: int | None, pinned: bool | None):
    statement = _owned_notes(owner_id)
    if query:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            search_text = Note.title + literal_column("' '") + Note.content
            vector = func.to_tsvector(literal_column("'simple'::regconfig"), search_text)
            statement = statement.where(vector.op("@@")(func.plainto_tsquery("simple", query)))
        else:
            pattern = f"%{query}%"
            statement = statement.where(or_(Note.title.ilike(pattern), cast(Note.content, String).ilike(pattern)))
    if folder_id is not None:
        statement = statement.where(Note.folder_id == folder_id)
    if tag_id is not None:
        statement = statement.where(Note.id.in_(select(note_tags.c.note_id).where(note_tags.c.tag_id == tag_id)))
    if pinned is not None:
        statement = statement.where(Note.is_pinned.is_(pinned))
    return statement


def list_notes(db: Session, owner_id: int, query: str | None = None, *, folder_id: int | None = None, tag_id: int | None = None, pinned: bool | None = None, limit: int = 50, offset: int = 0) -> tuple[list[Note], int]:
    statement = _filtered(db, owner_id, query, folder_id, tag_id, pinned)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(Note.id).order_by(None).subquery())) or 0
    rows = db.scalars(statement.order_by(Note.is_pinned.desc(), Note.updated_at.desc(), Note.id.desc()).limit(limit).offset(offset)).unique()
    return list(rows), total


def list_recent_notes(db: Session, owner_id: int, limit: int = 4) -> list[Note]:
    statement = _owned_notes(owner_id).order_by(Note.updated_at.desc(), Note.id.desc()).limit(limit)
    return list(db.scalars(statement).unique())


def get_folder(db: Session, owner_id: int, folder_id: int) -> Folder | None:
    return db.scalar(select(Folder).where(Folder.id == folder_id, Folder.owner_id == owner_id))


def list_folders(db: Session, owner_id: int) -> list[Folder]:
    return list(db.scalars(select(Folder).where(Folder.owner_id == owner_id).order_by(Folder.name)))


def get_tag(db: Session, owner_id: int, tag_id: int) -> Tag | None:
    return db.scalar(select(Tag).where(Tag.id == tag_id, Tag.owner_id == owner_id))


def list_tags(db: Session, owner_id: int) -> list[Tag]:
    return list(db.scalars(select(Tag).where(Tag.owner_id == owner_id).order_by(Tag.name)))


def _owned_revisions(owner_id: int, note_id: int):
    return select(NoteRevision).join(Note, Note.id == NoteRevision.note_id).where(NoteRevision.note_id == note_id, Note.owner_id == owner_id)


def list_note_revisions(db: Session, owner_id: int, note_id: int, *, source: str | None = None, limit: int = 50, offset: int = 0) -> tuple[list[NoteRevision], int]:
    statement = _owned_revisions(owner_id, note_id)
    if source:
        statement = statement.where(NoteRevision.source == source)
    total = db.scalar(select(func.count()).select_from(statement.with_only_columns(NoteRevision.id).subquery())) or 0
    return list(db.scalars(statement.order_by(NoteRevision.version.desc()).limit(limit).offset(offset))), total


def get_revision(db: Session, owner_id: int, note_id: int, version: int) -> NoteRevision | None:
    return db.scalar(_owned_revisions(owner_id, note_id).where(NoteRevision.version == version))
