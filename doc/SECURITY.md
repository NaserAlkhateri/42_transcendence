# Sijil - Security

What protects Sijil today, where it lives in the code, and what the rest of the stack (Caddy, uploads, WebSockets) still has to provide. Owner: Naser (NA-06). Keep this file in step with the code.

## Accounts and sessions

| Measure | Where |
| --- | --- |
| Passwords hashed with **Argon2id** (salted, RFC 9106 parameters), 10-128 characters | `app/auth/passwords.py`, `app/schemas/auth.py` |
| Login answers the same for an unknown email, a wrong password and a disabled account, and spends the same Argon2 time on each | `app/api/v1/auth.py` |
| Server-side sessions: a random 256-bit token in an **HttpOnly, Secure, SameSite=Lax** cookie; only its SHA-256 hash is stored | `app/auth/sessions.py`, `app/auth/dependencies.py` |
| Sessions end on logout, expiry (7 days), disabling the account, deleting it, or an admin password reset | same |
| A **new session** after a password change; every other session is revoked | `POST /api/v1/me/password` |
| Signing in again replaces the browser's previous session | `POST /api/v1/auth/login` |
| **CSRF**: every POST/PUT/PATCH/DELETE under `/api/v1` needs `X-CSRF-Token` equal to the `sijil_csrf` cookie (double submit); the token rotates on sign-in | `verify_csrf` in `app/auth/dependencies.py` |
| Temporary passwords (new staff, admin reset) must be replaced before the account can do anything else | `CurrentUser` / `must_change_password` |

**Known and accepted:** signup answers 409 when an email is already registered. Without email verification there is no way to hide that and still tell a real user why signup failed. Signups are rate-limited per IP instead.

## Throttling

| What | Limit (defaults) | Answer |
| --- | --- | --- |
| Login attempts per IP | 30 per 15 min | 429 + `Retry-After` |
| Failed logins per email | 10 per 15 min, then that email is locked for the window | 429, also for emails that don't exist |
| Signups per IP | 10 per hour | 429 |
| Business registrations per account | 5 per hour | 429 |
| Wrong current password on `/me/password`, per user | 10 per 15 min | 429 |
| Partner API, per key | 60 per minute, with `X-RateLimit-*` headers | 429 |
| Failed partner authentication, per IP | 60 per minute | 429 |

The per-email login lock is a trade-off: anyone who knows an address can keep that account locked for the window by failing on purpose. For this demo we prefer that to unlimited password guessing; a production system would add a CAPTCHA or a second factor instead of a hard lock. The limits are settings (`app/core/config.py`, documented in `backend/.env.example`). Counters live in process memory (`app/services/rate_limit.py`), which is correct for one API container; move them to Redis before running several.

**Behind Caddy, uvicorn must run with `--proxy-headers --forwarded-allow-ips=<caddy>`.** Otherwise every request appears to come from Caddy's address, and one attacker locks everyone out of the per-IP limits.

## Authorization

- Every protected route checks the role **and the organization**: `CurrentUser`, `PlatformAdmin` and `require_org_role` in `app/auth/`. The UI hides what a role can't use, but the API decides.
- Entity roles count only in an **approved** organization and only for an **active** membership.
- Nobody grants a role they don't hold: entity admins can assign entity roles in their own organization only, and platform roles are changed by platform admins only.
- There is always at least one active **platform admin** and, per organization, one active **entity admin** with an enabled account. The platform-admin check locks the admin rows; the entity-admin check locks the organization row on every path (entity admins, platform admins, and disabling or deleting an account). So two admins removing each other at the same moment can't leave none (`tests/test_security.py`, `tests/test_members_api.py`, `tests/test_admin_users_api.py`).
- Once a platform admin approves an organization, its entity admins can't change the verified name, type or trade licence number. Public timelines and the partner API show that name next to each record, so only a platform admin can change it. Business registrations are throttled per account.
- Only platform admins reset passwords. An entity admin can't: a member may be someone's personal account.
- `tests/test_cross_org_access.py` calls every organization-scoped route as another organization's admin and expects 403 with nothing changed.
- Service history is append-only. A database trigger refuses UPDATE and DELETE, and partner keys are read-only for vehicle data.

## Input validation

- **Backend:** every request body is a Pydantic model with bounded strings and lists and enums for fixed choices. Query parameters are bounded too: page sizes, page numbers and search length. VINs are normalized and validated on the server. Errors use one shape: `{"error": {"code", "message", "details?"}}`.
- **Frontend:** every form checks its fields before calling the API, mirroring the backend rules (`src/lib/validation.ts`, `src/lib/organizations.ts`, `src/lib/apiKeys.ts`). A 422 from the server is shown next to the field, with a readable summary (`errorMessage`, `serverFieldErrors` in `src/lib/api.ts`).
- JSON request bodies over 1 MB answer 413 (`MAX_REQUEST_BYTES`).
- Database access goes through SQLAlchemy with bound parameters. `LIKE` searches escape `%` and `_`.

## Privacy in responses

- Consumer timelines, PDFs and partner responses carry vehicle facts, the organization name, dates, mileage flags and correction reasons. They never carry owner, staff or customer data, or private notes (`tests/test_report_pdf.py`, `tests/test_partner_api.py`).
- Passwords, password hashes, session tokens and API key secrets never appear in responses or audit events. Temporary passwords and new API keys are shown once.
- Unexpected errors answer `500 internal_error` without details; the stack trace goes to the server log only.

## HTTP

Every API response carries:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: same-origin`
- `Cache-Control: no-store`

JSON responses also carry `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. When `COOKIE_SECURE=true`, which is the default and required in deployment, responses carry `Strict-Transport-Security` (`app/core/security.py`).

### Soft error statuses for the SPA

Chrome prints every fetch that answers 4xx as a console error, even when the page handles it (a wrong password, an email that is already registered, a form the server rejects). The SPA's API client (`frontend/src/lib/api.ts`) therefore sends `X-Sijil-Soft-Errors: 1` on its `/api/v1` calls. For those requests only, `app/core/soft_errors.py` sends a 4xx answer as `200` with the real status in `X-Sijil-Status` and `Vary: X-Sijil-Soft-Errors`. The body (the error envelope) and the other headers, such as `Retry-After`, do not change, and the client uses the real status for every decision. The check itself is not relaxed: a refused request is still refused. Requests without the header get the real status codes. That covers curl, Swagger, the tests and the partner API under `/api/partner`. `5xx` answers and WebSocket handshakes are never rewritten. A cross-site page cannot add the header, because there is no CORS. The uvicorn access log shows these answers as `200`.

## HTTPS deployment (VE-02)

VE-02 configures Caddy as the only published service. It redirects HTTP to HTTPS, applies security headers and a CSP to the SPA, and enforces `MAX_REQUEST_BYTES` on API traffic (the VE-03 document upload route has its own limit). Uvicorn trusts forwarded headers from the subnet shared with Caddy. PostgreSQL, MinIO and Redis are on a separate internal network.

## Licence documents (VE-03)

Only the document upload route has a 5 MiB request limit; other requests retain `MAX_REQUEST_BYTES`. FastAPI checks the limit while reading and verifies that the content decodes as the claimed format. PostgreSQL stores metadata under random MinIO keys; clients never receive those keys or public links. Downloads require a session, a role and the correct organisation scope, and are served as private, non-cacheable attachments. The SPA renders PDF previews on a canvas and restricts image previews to validated PNG/JPEG blobs. Platform-admin removal records an audit event and hides the file before the private object is purged.

## Live updates (VE-04)

Caddy accepts browser WebSockets over TLS. FastAPI checks the exact same-origin `Origin`, resolves the HttpOnly session cookie using the same lookup as REST, and rechecks it on the heartbeat. Redis has no host port. Each API process routes public timeline invalidations only to subscribed VINs and private notice invalidations only to the authenticated recipient. WS messages carry no notes, staff names or notification bodies. Small frames, command and subscription limits, and bounded queues protect the relay. Slow clients reconnect and recover from REST.

## Continuous integration and recovery (VE-08)

The CI workflow runs `pytest` with PostgreSQL and Redis, then checks frontend lint, tests, the build, and `npm audit` with a high-severity failure threshold. The deployment job uses temporary test credentials in a gitignored `.env` and verifies HTTPS and private licence recovery. The FastAPI, init, and MinIO containers run without Linux capabilities and with `no-new-privileges`. See the [backup and recovery guide](BACKUP.md) for handling archive copies and restoring into an isolated Compose project.

## Reporting

Found a problem? Tell the team in the project channel rather than opening a public issue, and include steps to reproduce.
