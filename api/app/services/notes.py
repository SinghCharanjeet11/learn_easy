from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload, with_loader_criteria

from app.models.note import Folder, Note, NoteRevision, RevisionSource, Tag
from app.repositories import notes as repository
from app.schemas.notes import FolderCreate, NoteCreate, NoteUpdate, TagCreate


def _folder_for_owner(db: Session, owner_id: int, folder_id: int | None) -> Folder | None:
    if folder_id is None:
        return None
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")
    return folder


def _tags_for_owner(db: Session, owner_id: int, tag_ids: list[int]) -> list[Tag]:
    unique_ids = set(tag_ids)
    if not unique_ids:
        return []
    tags = list(db.scalars(select(Tag).where(Tag.owner_id == owner_id, Tag.id.in_(unique_ids))))
    if len(tags) != len(unique_ids):
        raise HTTPException(status_code=404, detail="One or more tags were not found")
    return tags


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


def save_note(
    db: Session,
    owner_id: int,
    note_id: int,
    payload: NoteUpdate,
    if_match_version: int | None,
) -> Note:
    if payload.base_version is not None and if_match_version is not None and payload.base_version != if_match_version:
        raise HTTPException(status_code=400, detail="If-Match and base_version disagree")
    expected_version = if_match_version if if_match_version is not None else payload.base_version
    note = db.scalar(
        select(Note)
        .where(Note.id == note_id, Note.owner_id == owner_id)
        .options(selectinload(Note.tags), with_loader_criteria(Tag, Tag.owner_id == owner_id))
        .with_for_update()
    )
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    if expected_version is None:
        raise HTTPException(status_code=428, detail="If-Match or base_version is required")
    if note.version != expected_version:
        raise HTTPException(status_code=409, detail=f"Note changed since version {expected_version}; current version is {note.version}")

    changes = payload.model_dump(exclude_unset=True, exclude={"base_version"})
    if "title" in changes and changes["title"] is None:
        raise HTTPException(status_code=422, detail="Title cannot be null")
    if "content" in changes and changes["content"] is None:
        raise HTTPException(status_code=422, detail="Content cannot be null")
    if "folder_id" in changes:
        changes["folder"] = _folder_for_owner(db, owner_id, changes.pop("folder_id"))
    if "tag_ids" in changes:
        changes["tags"] = _tags_for_owner(db, owner_id, changes.pop("tag_ids") or [])

    for key, value in changes.items():
        setattr(note, key, value)
    note.version += 1
    db.add(NoteRevision(note_id=note.id, version=note.version, source=RevisionSource.RAW.value, title=note.title, content=note.content))
    db.commit()
    return repository.get_note(db, owner_id, note.id)  # type: ignore[return-value]


def delete_note(db: Session, owner_id: int, note_id: int, if_match_version: int | None) -> None:
    note = repository.get_note(db, owner_id, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    if if_match_version is None:
        raise HTTPException(status_code=428, detail="If-Match is required")
    if note.version != if_match_version:
        raise HTTPException(status_code=409, detail=f"Note changed; current version is {note.version}")
    db.delete(note)
    db.commit()


def create_folder(db: Session, owner_id: int, payload: FolderCreate) -> Folder:
    if db.scalar(select(Folder.id).where(Folder.owner_id == owner_id, Folder.name == payload.name)) is not None:
        raise HTTPException(status_code=409, detail="Folder already exists")
    folder = Folder(owner_id=owner_id, name=payload.name)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


def update_folder(db: Session, owner_id: int, folder_id: int, payload: FolderCreate) -> Folder:
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")
    duplicate = db.scalar(select(Folder.id).where(Folder.owner_id == owner_id, Folder.name == payload.name, Folder.id != folder_id))
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="Folder already exists")
    folder.name = payload.name
    db.commit()
    db.refresh(folder)
    return folder


def delete_folder(db: Session, owner_id: int, folder_id: int) -> None:
    folder = repository.get_folder(db, owner_id, folder_id)
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")
    if db.scalar(select(Note.id).where(Note.owner_id == owner_id, Note.folder_id == folder_id).limit(1)) is not None:
        raise HTTPException(status_code=409, detail="Move notes out of this folder before deleting it")
    db.delete(folder)
    db.commit()


def create_tag(db: Session, owner_id: int, payload: TagCreate) -> Tag:
    if db.scalar(select(Tag.id).where(Tag.owner_id == owner_id, Tag.name == payload.name)) is not None:
        raise HTTPException(status_code=409, detail="Tag already exists")
    tag = Tag(owner_id=owner_id, name=payload.name)
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return tag


def update_tag(db: Session, owner_id: int, tag_id: int, payload: TagCreate) -> Tag:
    tag = repository.get_tag(db, owner_id, tag_id)
    if tag is None:
        raise HTTPException(status_code=404, detail="Tag not found")
    duplicate = db.scalar(select(Tag.id).where(Tag.owner_id == owner_id, Tag.name == payload.name, Tag.id != tag_id))
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="Tag already exists")
    tag.name = payload.name
    db.commit()
    db.refresh(tag)
    return tag


def delete_tag(db: Session, owner_id: int, tag_id: int) -> None:
    tag = repository.get_tag(db, owner_id, tag_id)
    if tag is None:
        raise HTTPException(status_code=404, detail="Tag not found")
    attached_note = db.scalar(
        select(Note.id).join(Note.tags).where(Note.owner_id == owner_id, Tag.owner_id == owner_id, Tag.id == tag_id).limit(1)
    )
    if attached_note is not None:
        raise HTTPException(status_code=409, detail="Remove this tag from notes before deleting it")
    db.delete(tag)
    db.commit()
