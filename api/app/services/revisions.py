"""Note version and revision rules.

Every write bumps `Note.version` (optimistic concurrency). Only content changes append history:
raw title/content → `raw`; accepted AI suggestion → `ai`; learner edit of the polished text → `user`.
"""
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.note import Note, NoteRevision, RevisionSource
from app.repositories import notes as repository


def bump(db: Session, note: Note, source: RevisionSource | None) -> None:
    note.version += 1
    if source is None:
        return
    content = note.content if source == RevisionSource.RAW else (note.polished_content or "")
    db.add(NoteRevision(note_id=note.id, version=note.version, source=source.value, title=note.title, content=content))


def restore(db: Session, owner_id: int, note_id: int, version: int, expected_version: int) -> Note:
    from app.services.notes import check_version

    note = repository.get_note_for_update(db, owner_id, note_id)
    if note is None:
        raise NotFound("Note not found")
    check_version(note, expected_version)
    revision = repository.get_revision(db, owner_id, note_id, version)
    if revision is None:
        raise NotFound("Revision not found")
    if revision.source == RevisionSource.RAW.value:
        note.title, note.content = revision.title, revision.content
        bump(db, note, RevisionSource.RAW)
    else:
        note.polished_content = revision.content
        bump(db, note, RevisionSource.USER)
    db.commit()
    return repository.get_note(db, owner_id, note_id)  # type: ignore[return-value]
