"""Opt-in "soft" error statuses for Sijil's own browser app.

Chrome prints every fetch or XHR that answers 4xx as a red console line ("Failed to load resource: the server
responded with a status of 401"), even when the page handles the answer: a mistyped password, an email that is
already registered, a form the server rejects. The SPA's API client therefore sends `X-Sijil-Soft-Errors: 1`, and
for those requests only a 4xx answer from /api/v1 goes out as 200 with the real status in `X-Sijil-Status`. The
body (the usual {"error": {...}} envelope) and every other header (Retry-After, WWW-Authenticate, ...) are
unchanged; the client reads the real status from the header.

Every other caller (curl, Swagger "Try it out", tests, the partner API under /api/partner) gets the real status
codes. 5xx answers and WebSocket handshakes are never rewritten."""

from starlette.types import ASGIApp, Message, Receive, Scope, Send

SOFT_ERRORS_HEADER = "X-Sijil-Soft-Errors"
STATUS_HEADER = "X-Sijil-Status"
SOFT_ERRORS_PREFIX = "/api/v1/"

_REQUEST_HEADER = SOFT_ERRORS_HEADER.lower().encode()


def wants_soft_errors(scope: Scope) -> bool:
    """Only HTTP requests to /api/v1 that carry `X-Sijil-Soft-Errors: 1`."""
    if scope["type"] != "http" or not scope.get("path", "").startswith(SOFT_ERRORS_PREFIX):
        return False
    return any(name == _REQUEST_HEADER and value.strip() == b"1" for name, value in scope.get("headers", ()))


class SoftErrors:
    """Pure ASGI, so it sees the final status of every answer from the routes, the exception handlers and the
    body-size checks once it is registered outside them (see main.create_app)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not wants_soft_errors(scope):
            await self.app(scope, receive, send)
            return

        async def soft_send(message: Message) -> None:
            if message["type"] == "http.response.start" and 400 <= message["status"] < 500:
                headers = list(message.get("headers", ()))
                headers.append((STATUS_HEADER.lower().encode(), str(message["status"]).encode()))
                # The answer depends on the request header; no cache may hand it to a client that did not ask.
                headers.append((b"vary", SOFT_ERRORS_HEADER.encode()))
                message = {**message, "status": 200, "headers": headers}
            await send(message)

        await self.app(scope, receive, soft_send)
