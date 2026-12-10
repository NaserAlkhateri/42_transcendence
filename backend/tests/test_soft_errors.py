"""The SPA's opt-in soft error statuses (app.core.soft_errors): with `X-Sijil-Soft-Errors: 1` a 4xx from /api/v1
answers 200 with the real status in `X-Sijil-Status`, so expected mistakes leave the browser console clean.
Without the header, and for the partner API, 5xx answers and WebSockets, nothing changes."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.soft_errors import wants_soft_errors
from app.main import create_app
from tests.auth_helpers import PASSWORD, add_user, csrf

SOFT = {"X-Sijil-Soft-Errors": "1"}
VIN = "JTMHX01J5M4012345"


def login(client: TestClient, email: str, password: str = PASSWORD, *, soft: bool):
    headers = {**csrf(client), **(SOFT if soft else {})}
    return client.post("/api/v1/auth/login", json={"email": email, "password": password}, headers=headers)


def assert_soft(response, status: int, code: str) -> None:
    assert response.status_code == 200
    assert response.headers["X-Sijil-Status"] == str(status)
    assert "X-Sijil-Soft-Errors" in response.headers["Vary"]
    assert response.json()["error"]["code"] == code


def test_wrong_password_is_a_soft_401_only_when_asked(client: TestClient, db: Session) -> None:
    add_user(db, "omar@example.ae")

    real = login(client, "omar@example.ae", "wrong-password-1", soft=False)
    soft = login(client, "omar@example.ae", "wrong-password-1", soft=True)

    assert real.status_code == 401
    assert "X-Sijil-Status" not in real.headers
    assert_soft(soft, 401, "invalid_credentials")
    assert soft.json() == real.json()  # same envelope, only the status line moves to a header
    # The security headers still apply to the rewritten answer.
    assert soft.headers["Cache-Control"] == "no-store"
    assert soft.headers["X-Content-Type-Options"] == "nosniff"


def test_successes_are_untouched(client: TestClient, db: Session) -> None:
    add_user(db, "mariam@example.ae")
    signed_in = login(client, "mariam@example.ae", soft=True)
    assert signed_in.status_code == 200
    assert "X-Sijil-Status" not in signed_in.headers
    session = client.get("/api/v1/auth/session", headers=SOFT)
    assert session.status_code == 200 and "X-Sijil-Status" not in session.headers
    assert "Vary" not in session.headers


def test_missing_session_is_a_soft_401(client: TestClient) -> None:
    assert client.get("/api/v1/me").status_code == 401
    assert_soft(client.get("/api/v1/me", headers=SOFT), 401, "not_authenticated")


def test_validation_errors_keep_their_details(client: TestClient) -> None:
    body = {"email": "not-an-email", "password": "x", "full_name": ""}
    real = client.post("/api/v1/auth/signup", json=body, headers=csrf(client))
    soft = client.post("/api/v1/auth/signup", json=body, headers={**csrf(client), **SOFT})
    assert real.status_code == 422
    assert_soft(soft, 422, "validation_error")
    assert soft.json()["error"]["details"] == real.json()["error"]["details"]


def test_duplicate_email_is_a_soft_409(client: TestClient) -> None:
    body = {"email": "sara@example.ae", "password": PASSWORD, "full_name": "Sara"}
    assert client.post("/api/v1/auth/signup", json=body, headers=csrf(client)).status_code == 201
    again = client.post("/api/v1/auth/signup", json=body, headers={**csrf(client), **SOFT})
    assert_soft(again, 409, "email_taken")


def test_unknown_api_paths_are_a_soft_404(client: TestClient) -> None:
    assert client.get("/api/v1/no-such-thing").status_code == 404
    assert_soft(client.get("/api/v1/no-such-thing", headers=SOFT), 404, "not_found")


def test_rate_limits_keep_retry_after(client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "login_attempts_per_ip", 1)
    add_user(db, "busy@example.ae")
    assert_soft(login(client, "busy@example.ae", "wrong-password-1", soft=True), 401, "invalid_credentials")

    blocked = login(client, "busy@example.ae", soft=True)
    assert_soft(blocked, 429, "rate_limited")
    assert int(blocked.headers["Retry-After"]) >= 1


def test_csrf_failures_are_soft_and_still_refused(client: TestClient, db: Session) -> None:
    add_user(db, "csrf@example.ae")
    body = {"email": "csrf@example.ae", "password": PASSWORD}
    real = client.post("/api/v1/auth/login", json=body)
    soft = client.post("/api/v1/auth/login", json=body, headers={**SOFT, "X-CSRF-Token": "forged"})
    assert real.status_code == 403
    assert_soft(soft, 403, "csrf_failed")
    assert "sijil_session" not in client.cookies  # a soft answer is still a refusal


def test_body_limits_from_the_security_middleware_are_soft(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "max_request_bytes", 1_000)
    headers = {"Content-Type": "application/json", **SOFT}
    declared = client.post("/api/v1/auth/login", content=b"x" * 2_000, headers=headers)
    assert_soft(declared, 413, "payload_too_large")

    def chunks():
        for _ in range(4):
            yield b"x" * 600

    streamed = client.post("/api/v1/auth/login", content=chunks(), headers=headers)
    assert_soft(streamed, 413, "payload_too_large")


def test_server_errors_are_never_rewritten(db: Session) -> None:
    app = create_app()

    @app.get("/api/v1/boom")
    def boom() -> None:
        raise RuntimeError("unexpected")

    with TestClient(app, base_url="https://testserver", raise_server_exceptions=False) as c:
        response = c.get("/api/v1/boom", headers=SOFT)
    assert response.status_code == 500
    assert "X-Sijil-Status" not in response.headers
    assert response.json()["error"]["code"] == "internal_error"


def test_partner_api_always_answers_real_codes(client: TestClient) -> None:
    response = client.get(f"/api/partner/v1/vehicles/{VIN}", headers=SOFT)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "ApiKey"
    assert "X-Sijil-Status" not in response.headers


@pytest.mark.parametrize(
    "scope_type, path, header, expected",
    [
        ("http", "/api/v1/auth/login", b"1", True),
        ("http", "/api/v1/auth/login", b"0", False),
        ("http", "/api/v1/auth/login", None, False),
        ("http", "/api/partner/v1/watches", b"1", False),
        ("http", "/health", b"1", False),
        ("websocket", "/api/v1/ws", b"1", False),
    ],
)
def test_only_spa_http_calls_to_api_v1_opt_in(scope_type: str, path: str, header: bytes | None, expected: bool) -> None:
    headers = [(b"x-sijil-soft-errors", header)] if header is not None else []
    assert wants_soft_errors({"type": scope_type, "path": path, "headers": headers}) is expected
