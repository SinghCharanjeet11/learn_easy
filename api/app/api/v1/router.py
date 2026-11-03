from fastapi import APIRouter

from app.api.routes.auth import router as auth_router
from app.api.routes.code_lab import router as code_lab_router
from app.api.routes.health import router as health_router
from app.api.routes.learning import router as learning_router
from app.api.routes.note_library import folders_router, tags_router
from app.api.routes.notes import router as notes_router
from app.api.routes.resources import router as resources_router
from app.api.routes.tutor import router as tutor_router

router = APIRouter(prefix="/api/v1")
router.include_router(health_router)
router.include_router(auth_router)
router.include_router(notes_router)
router.include_router(folders_router)
router.include_router(tags_router)
router.include_router(resources_router)
router.include_router(tutor_router)
router.include_router(code_lab_router)
router.include_router(learning_router)
