from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequest, Duplicate, InUse, NotFound, PreconditionRequired, SemanticValidation, VersionConflict
from app.models.note import Folder, Note, NoteRevision, RevisionSource, Tag
from app.repositories import notes as repository
from app.schemas.notes import FolderCreate, NoteCreate, NoteUpdate, TagCreate
from app.services import revisions

CONTENT_FIELDS = {"title", "content"}


def _folder_for_owner(db: Session, owner_id: int, folder_id: int | None) -> Folder | None:
    if folder_id is None:
        return None
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise NotFound("Folder not found")
    return folder


def _tags_for_owner(db: Session, owner_id: int, tag_ids: list[int]) -> list[Tag]:
    unique_ids = set(tag_ids)
    if not unique_ids:
        return []
    tags = list(db.scalars(select(Tag).where(Tag.owner_id == owner_id, Tag.id.in_(unique_ids))))
    if len(tags) != len(unique_ids):
        raise NotFound("One or more tags were not found")
    return tags


def resolve_expected_version(if_match_version: int | None, base_version: int | None) -> int:
    if base_version is not None and if_match_version is not None and base_version != if_match_version:
        raise BadRequest("If-Match and base_version disagree")
    expected = if_match_version if if_match_version is not None else base_version
    if expected is None:
        raise PreconditionRequired("If-Match or base_version is required")
    return expected


def check_version(note: Note, expected_version: int) -> None:
    if note.version != expected_version:
        raise VersionConflict(f"Note changed since version {expected_version}; current version is {note.version}", details={"current_version": note.version})


def _locked_note(db: Session, owner_id: int, note_id: int) -> Note:
    note = repository.get_note_for_update(db, owner_id, note_id)
    if note is None:
        raise NotFound("Note not found")
    return note


def create_note(db: Session, owner_id: int, payload: NoteCreate) -> Note:
    values = payload.model_dump(exclude={"tag_ids"})
    values["folder"] = _folder_for_owner(db, owner_id, payload.folder_id)
    values["tags"] = _tags_for_owner(db, owner_id, payload.tag_ids)
    note = Note(owner_id=owner_id, version=1, **values)
    db.add(note)
    db.flush()
    db.add(NoteRevision(note_id=note.id, version=note.version, source=RevisionSource.RAW.value, title=note.title, content=note.content))
    db.commit()
    return repository.get_note(db, owner_id, note.id)  # type: ignore[return-value]


def save_note(db: Session, owner_id: int, note_id: int, payload: NoteUpdate, if_match_version: int | None) -> Note:
    expected = resolve_expected_version(if_match_version, payload.base_version)
    note = _locked_note(db, owner_id, note_id)
    check_version(note, expected)
    changes = payload.model_dump(exclude_unset=True, exclude={"base_version"})
    for field in ("title", "content"):
        if field in changes and changes[field] is None:
            raise SemanticValidation(f"{field.capitalize()} cannot be null")
    if "folder_id" in changes:
        changes["folder"] = _folder_for_owner(db, owner_id, changes.pop("folder_id"))
    if "tag_ids" in changes:
        changes["tags"] = _tags_for_owner(db, owner_id, changes.pop("tag_ids") or [])
    content_changed = any(field in changes and changes[field] != getattr(note, field) for field in CONTENT_FIELDS)
    for key, value in changes.items():
        setattr(note, key, value)
    revisions.bump(db, note, RevisionSource.RAW if content_changed else None)
    db.commit()
    return repository.get_note(db, owner_id, note.id)  # type: ignore[return-value]


def save_polished(db: Session, owner_id: int, note_id: int, polished_content: str, expected_version: int | None) -> Note:
    if expected_version is None:
        raise PreconditionRequired("If-Match is required")
    note = _locked_note(db, owner_id, note_id)
    check_version(note, expected_version)
    if note.polished_content == polished_content:
        return note
    note.polished_content = polished_content
    revisions.bump(db, note, RevisionSource.USER)
    db.commit()
    return repository.get_note(db, owner_id, note.id)  # type: ignore[return-value]


def delete_note(db: Session, owner_id: int, note_id: int, if_match_version: int | None) -> None:
    note = repository.get_note(db, owner_id, note_id)
    if note is None:
        raise NotFound("Note not found")
    if if_match_version is None:
        raise PreconditionRequired("If-Match is required")
    check_version(note, if_match_version)
    db.delete(note)
    db.commit()


def require_note(db: Session, owner_id: int, note_id: int) -> Note:
    note = repository.get_note(db, owner_id, note_id)
    if note is None:
        raise NotFound("Note not found")
    return note


def create_folder(db: Session, owner_id: int, payload: FolderCreate) -> Folder:
    if db.scalar(select(Folder.id).where(Folder.owner_id == owner_id, Folder.name == payload.name)) is not None:
        raise Duplicate("Folder already exists")
    folder = Folder(owner_id=owner_id, name=payload.name)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


def update_folder(db: Session, owner_id: int, folder_id: int, payload: FolderCreate) -> Folder:
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise NotFound("Folder not found")
    if db.scalar(select(Folder.id).where(Folder.owner_id == owner_id, Folder.name == payload.name, Folder.id != folder_id)) is not None:
        raise Duplicate("Folder already exists")
    folder.name = payload.name
    db.commit()
    db.refresh(folder)
    return folder


def delete_folder(db: Session, owner_id: int, folder_id: int) -> None:
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise NotFound("Folder not found")
    if db.scalar(select(Note.id).where(Note.owner_id == owner_id, Note.folder_id == folder_id).limit(1)) is not None:
        raise InUse("Move notes out of this folder before deleting it")
    db.delete(folder)
    db.commit()


def create_tag(db: Session, owner_id: int, payload: TagCreate) -> Tag:
    if db.scalar(select(Tag.id).where(Tag.owner_id == owner_id, Tag.name == payload.name)) is not None:
        raise Duplicate("Tag already exists")
    tag = Tag(owner_id=owner_id, name=payload.name)
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return tag


def update_tag(db: Session, owner_id: int, tag_id: int, payload: TagCreate) -> Tag:
    tag = repository.get_tag(db, owner_id, tag_id)
    if tag is None:
        raise NotFound("Tag not found")
    if db.scalar(select(Tag.id).where(Tag.owner_id == owner_id, Tag.name == payload.name, Tag.id != tag_id)) is not None:
        raise Duplicate("Tag already exists")
    tag.name = payload.name
    db.commit()
    db.refresh(tag)
    return tag


def delete_tag(db: Session, owner_id: int, tag_id: int) -> None:
    tag = repository.get_tag(db, owner_id, tag_id)
    if tag is None:
        raise NotFound("Tag not found")
    attached = db.scalar(select(Note.id).join(Note.tags).where(Note.owner_id == owner_id, Tag.owner_id == owner_id, Tag.id == tag_id).limit(1))
    if attached is not None:
        raise InUse("Remove this tag from notes before deleting it")
    db.delete(tag)
    db.commit()
