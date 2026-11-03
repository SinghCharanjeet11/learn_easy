from sqlalchemy import String, cast, func, literal_column, or_, select
from sqlalchemy.orm import Session, selectinload, with_loader_criteria

from app.models.note import Folder, Note, NoteRevision, Tag


def get_note(db: Session, owner_id: int, note_id: int) -> Note | None:
    statement = select(Note).where(Note.id == note_id, Note.owner_id == owner_id).options(
        selectinload(Note.tags), with_loader_criteria(Tag, Tag.owner_id == owner_id)
    )
    return db.scalar(statement)


def list_notes(db: Session, owner_id: int, query: str | None = None) -> list[Note]:
    statement = select(Note).where(Note.owner_id == owner_id).options(
        selectinload(Note.tags), with_loader_criteria(Tag, Tag.owner_id == owner_id)
    )
    if query:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            search_text = Note.title + literal_column("' '") + Note.content
            vector = func.to_tsvector(literal_column("'simple'::regconfig"), search_text)
            statement = statement.where(vector.op("@@")(func.plainto_tsquery("simple", query)))
        else:
            pattern = f"%{query}%"
            statement = statement.where(or_(Note.title.ilike(pattern), cast(Note.content, String).ilike(pattern)))
    return list(db.scalars(statement.order_by(Note.is_pinned.desc(), Note.updated_at.desc())).unique())


def list_recent_notes(db: Session, owner_id: int, limit: int = 4) -> list[Note]:
    statement = select(Note).where(Note.owner_id == owner_id).options(
        selectinload(Note.tags), with_loader_criteria(Tag, Tag.owner_id == owner_id)
    ).order_by(Note.updated_at.desc(), Note.id.desc()).limit(limit)
    return list(db.scalars(statement).unique())


def get_folder(db: Session, owner_id: int, folder_id: int) -> Folder | None:
    return db.scalar(select(Folder).where(Folder.id == folder_id, Folder.owner_id == owner_id))


def list_folders(db: Session, owner_id: int) -> list[Folder]:
    return list(db.scalars(select(Folder).where(Folder.owner_id == owner_id).order_by(Folder.name)))


def get_tag(db: Session, owner_id: int, tag_id: int) -> Tag | None:
    return db.scalar(select(Tag).where(Tag.id == tag_id, Tag.owner_id == owner_id))


def list_tags(db: Session, owner_id: int) -> list[Tag]:
    return list(db.scalars(select(Tag).where(Tag.owner_id == owner_id).order_by(Tag.name)))


def list_note_revisions(db: Session, owner_id: int, note_id: int) -> list[NoteRevision]:
    statement = select(NoteRevision).join(Note, Note.id == NoteRevision.note_id).where(
        NoteRevision.note_id == note_id,
        Note.owner_id == owner_id,
    ).order_by(NoteRevision.version.desc())
    return list(db.scalars(statement))
