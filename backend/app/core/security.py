"""HTTP hardening applied to every API response (NA-06). Caddy (VE-02) terminates TLS and should send the same
headers for the frontend's static files; see the Security section of README.md."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import get_settings
from app.core.document_limits import DOCUMENT_MAX_BYTES, DOCUMENT_UPLOAD_PATH
from app.core.errors import error_body


class BodyTooLarge(StarletteHTTPException):
    """Raised while the body is being read; the HTTP error handler answers 413 `payload_too_large`."""

    def __init__(self) -> None:
        super().__init__(status_code=413, detail="The request body is too large.")


def body_limit(method: str, path: str) -> int:
    """Licence uploads may be larger than ordinary JSON requests."""
    is_upload = method == "POST" and DOCUMENT_UPLOAD_PATH.fullmatch(path)
    return DOCUMENT_MAX_BYTES if is_upload else get_settings().max_request_bytes


class StreamedBodyLimit:
    """Counts the bytes actually received. A chunked request has no Content-Length, so the header check alone
    would let it through when the API is reached without Caddy in front (Caddy enforces the same limit)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = body_limit(scope.get("method", ""), scope.get("path", ""))
        received = 0

        async def counted_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise BodyTooLarge()
            return message

        await self.app(scope, counted_receive, send)


def install_security(app: FastAPI) -> None:
    app.add_middleware(StreamedBodyLimit)

    @app.middleware("http")
    async def harden(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        settings = get_settings()
        length = request.headers.get("content-length")
        limit = body_limit(request.method, request.url.path)
        if length is not None and length.isdigit() and int(length) > limit:
            return JSONResponse(
                status_code=413, content=error_body("payload_too_large", "The request body is too large.")
            )

        response = await call_next(request)
        headers = response.headers
        headers.setdefault("X-Content-Type-Options", "nosniff")
        headers.setdefault("Referrer-Policy", "same-origin")
        headers.setdefault("X-Frame-Options", "DENY")
        if headers.get("content-type", "").startswith("application/json"):
            # JSON answers are data, never pages: nothing may run, load or frame them. Swagger pages and the
            # PDF report keep their own behaviour (X-Frame-Options still stops framing).
            headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        if request.url.path.startswith("/api/"):
            headers.setdefault("Cache-Control", "no-store")  # personal data must not sit in shared caches
        if settings.cookie_secure:
            headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response
