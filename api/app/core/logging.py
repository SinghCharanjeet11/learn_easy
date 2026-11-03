import logging
import re
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.core.exception import error_payload

logger = logging.getLogger("learneasy.request")


def install_request_logging(application: FastAPI) -> None:
    @application.middleware("http")
    async def request_context(request: Request, call_next):
        supplied_id = request.headers.get("X-Request-ID", "")
        request_id = supplied_id if re.fullmatch(r"[A-Za-z0-9._-]{1,128}", supplied_id) else str(uuid.uuid4())
        request.state.request_id = request_id
        started = time.monotonic()
        try:
            response = await call_next(request)
        except Exception as exc:
            logger.error("request_failed request_id=%s method=%s path=%s error_type=%s", request_id, request.method, request.url.path, type(exc).__name__)
            response = JSONResponse(error_payload(request, "internal_error", "An unexpected error occurred"), status_code=500)
        response.headers["X-Request-ID"] = request_id
        logger.info("request_complete request_id=%s method=%s path=%s status=%s duration_ms=%.1f", request_id, request.method, request.url.path, response.status_code, (time.monotonic() - started) * 1000)
        return response
