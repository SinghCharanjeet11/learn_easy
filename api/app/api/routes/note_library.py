from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.db.session import get_db
from app.models.note import Folder, Tag
from app.models.user import User
from app.repositories import notes as repository
from app.schemas.notes import FolderCreate, FolderResponse, TagCreate, TagResponse
from app.services import notes as service

folders_router = APIRouter(prefix="/folders", tags=["note folders"])
tags_router = APIRouter(prefix="/tags", tags=["note tags"])


@folders_router.get("", response_model=list[FolderResponse])
def list_folders(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Folder]:
    return repository.list_folders(db, user.id)


@folders_router.post("", response_model=FolderResponse, status_code=201, dependencies=[Depends(require_csrf)])
def create_folder(payload: FolderCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Folder:
    return service.create_folder(db, user.id, payload)


@folders_router.patch("/{folder_id}", response_model=FolderResponse, dependencies=[Depends(require_csrf)])
def update_folder(folder_id: int, payload: FolderCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Folder:
    return service.update_folder(db, user.id, folder_id, payload)


@folders_router.delete("/{folder_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_folder(folder_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    service.delete_folder(db, user.id, folder_id)
    return Response(status_code=204)


@tags_router.get("", response_model=list[TagResponse])
def list_tags(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Tag]:
    return repository.list_tags(db, user.id)


@tags_router.post("", response_model=TagResponse, status_code=201, dependencies=[Depends(require_csrf)])
def create_tag(payload: TagCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Tag:
    return service.create_tag(db, user.id, payload)


@tags_router.patch("/{tag_id}", response_model=TagResponse, dependencies=[Depends(require_csrf)])
def update_tag(tag_id: int, payload: TagCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Tag:
    return service.update_tag(db, user.id, tag_id, payload)


@tags_router.delete("/{tag_id}", status_code=204, dependencies=[Depends(require_csrf)])
def delete_tag(tag_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Response:
    service.delete_tag(db, user.id, tag_id)
    return Response(status_code=204)
