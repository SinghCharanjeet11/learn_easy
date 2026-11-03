from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

import app.models  # noqa: F401  (register every table)
from app.api.v1.router import router as v1_router
from app.core.config import get_settings
from app.core.errors import DomainError
from app.core.exception import domain_error_handler, http_exception_handler, validation_exception_handler
from app.core.headers import install_security_headers
from app.core.logging import configure_logging, install_request_logging


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    docs = settings.expose_api_docs
    application = FastAPI(
        title=settings.app_name, version="0.2.0",
        docs_url="/docs" if docs else None, redoc_url=None, openapi_url="/openapi.json" if docs else None,
    )
    install_security_headers(application)
    install_request_logging(application)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "X-Request-ID", "If-Match"],
        expose_headers=["ETag", "X-Request-ID", "X-Total-Count", "Retry-After"],
    )
    application.add_exception_handler(DomainError, domain_error_handler)
    application.add_exception_handler(StarletteHTTPException, http_exception_handler)
    application.add_exception_handler(RequestValidationError, validation_exception_handler)
    application.include_router(v1_router)
    return application


app = create_app()
