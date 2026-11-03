from fastapi import FastAPI, Request

DOC_PATHS = ("/docs", "/redoc", "/openapi.json")


def install_security_headers(application: FastAPI) -> None:
    @application.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if not request.url.path.startswith(DOC_PATHS):
            # Swagger UI needs its own scripts; JSON API responses need nothing.
            response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        if request.cookies.get("access_token"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response
