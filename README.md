*This project has been created as part of the 42 curriculum by amersha, haeltahi, nalkhate, vlyubick.*

# Sijil - Vehicle History Platform


## Description
Sijil (سجل, "record") is a UAE-focused vehicle service-history **demo** for the 42 `ft_transcendence` project (subject v21.2). Consumers look up vehicle details and service history by VIN. Approved dealers and workshops submit maintenance and repair records. Partners can read vehicle history and manage their watchlists through a key-protected API. The demo uses fictional data.

### Key features

- VIN lookup with a filterable service timeline, a vehicle estimate decoded from the VIN, and a vehicle-only PDF report in English and Arabic.
- Business registration with private licence uploads, platform-admin approval, organisation members and staff accounts.
- Append-only service history with mileage flags, linked corrections, advanced record search, and CSV/JSON import and export.
- Live timeline updates and watch alerts over WebSocket, with a notification inbox whose read state follows you across sessions.
- Role-based administration: users and roles, organisations, the flagged-readings queue, the audit log and partner API keys.
- A rate-limited partner API with admin-issued keys, for reading vehicle history and managing partner watchlists.
- The whole interface in English and Arabic, with full right-to-left mirroring, tested in Chrome, Firefox and Edge.

## Instructions

### Prerequisites

- Git, a running Docker Desktop or Docker Engine, and the Compose v2 plugin. Verified with Docker Engine 28.0.4 and Compose v2.34.0.
- Free TCP ports `80` and `443` on `127.0.0.1`, `curl` for the HTTPS check, and Chrome for the demo.
- Internet access for the first build, which pulls base images and locked dependencies and builds the pinned MinIO source. Python 3.12 and Node.js 24 are provided by the Dockerfiles.

### Start the application

1. Open the repository root. Run `docker version` and `docker compose version` to check the Docker daemon and Compose plugin. Create `.env` if it does not already exist.

   ```bash
   test -f .env || cp .env.example .env
   ```

2. In `.env`, set distinct values for `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, and `SEED_DEMO_PASSWORD`. Use at least eight characters for the MinIO password and quote values containing a literal `$` or `#` with single quotes. Keep `.env` out of Git. Keep `SEED_DEMO_DATA=true`, `SIJIL_HOST=localhost`, and `SIJIL_BIND_IP=127.0.0.1` for the demo. Leave `SEED_PARTNER_API_KEY` blank unless you need the [optional demo key](doc/PARTNER_API.md#for-the-sijil-team).
3. Start the whole stack with one command.

   ```bash
   docker compose up --build -d
   ```

4. Run `docker compose ps -a`. Expect `db`, `minio`, `redis`, and `api` to be healthy, `caddy` to be running, and `init` to show `Exited (0)` after applying migrations and loading the demo data.

### Open the local HTTPS demo

Caddy listens on loopback and creates a local CA for `https://localhost`. Copy the public root certificate once per Compose data volume:

```bash
sijil_tls_dir=$(mktemp -d)
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$sijil_tls_dir/root.crt"
curl --cacert "$sijil_tls_dir/root.crt" --fail https://localhost/health
```

Expect `{"status":"ok","database":"ok"}`. Follow the [Caddy local HTTPS instructions](https://caddyserver.com/docs/running#local-https-with-docker) to trust the copied root certificate in your browser or system. Open [https://localhost](https://localhost) in Chrome, look up VIN `JTMHX01J5M4012345`, and sign in as `consumer@sijil.demo` with the demo password from `.env`. The footer links to Privacy Policy and Terms of Service. See the [demo account list](backend/README.md#database-and-demo-data) for other roles and VINs.

The [app API reference](https://localhost/api/v1/docs) and [partner API reference](https://localhost/api/partner/v1/docs) are served over HTTPS. `docker compose down` stops the stack and keeps the database, licence documents, and local CA. See the [deployment guide](doc/DEPLOYMENT.md) for hosted HTTPS, troubleshooting, and the team integration checklist. GitHub Actions runs backend and frontend checks, a clean Compose deployment, and a PostgreSQL/MinIO recovery drill on each pull request. See the [backup and recovery guide](doc/BACKUP.md) for backup commands and local rehearsal.

## Technical Stack

| Layer | Choice and rationale |
| --- | --- |
| Frontend | React and TypeScript support reusable components and typed API calls. Vite builds the SPA, React Router handles navigation, and Tailwind provides shared styling. |
| Backend | FastAPI serves REST, generated OpenAPI, and WebSockets from one app. SQLAlchemy maps the relational model and Alembic versions changes to it. |
| Database | PostgreSQL 16 provides foreign keys, uniqueness constraints, and row locks for concurrent mileage checks. JSONB stores notification and audit details. |
| Licence storage | MinIO keeps private licence bytes on a separate volume. PostgreSQL stores their metadata, and FastAPI authorizes each upload and download. |
| Live updates | Redis pub/sub distributes WebSocket events across API processes. PostgreSQL stores records, notifications, and read state so clients can recover after reconnecting. |
| Deployment | Docker Compose starts the whole application in one command. Caddy serves the SPA and proxies API and WebSocket traffic on one HTTPS origin. |
| VIN decoding | A local manufacturer and model-year estimate works offline, with optional NHTSA vPIC enrichment for missing vehicle details. See the [VIN decoder API and configuration](backend/README.md#vin-decoding-ve-09). |

## Database Schema

PostgreSQL 16, with the schema versioned by Alembic (head `0006`). There are 12 application tables. Every table has a `uuid` primary key and a `created_at timestamptz` column.

```mermaid
erDiagram
    USERS ||..o{ SESSIONS : has
    USERS ||..o{ ORGANIZATION_MEMBERS : joins
    ORGANIZATIONS ||..o{ ORGANIZATION_MEMBERS : includes
    ORGANIZATIONS ||..o{ ORGANIZATION_DOCUMENTS : owns
    USERS |o..o{ ORGANIZATION_DOCUMENTS : uploads
    VEHICLES ||..o{ SERVICE_RECORDS : has
    ORGANIZATIONS |o..o{ SERVICE_RECORDS : submits
    USERS |o..o{ SERVICE_RECORDS : records
    SERVICE_RECORDS |o..o| SERVICE_RECORDS : corrects
    USERS ||..o{ WATCHLISTS : follows
    VEHICLES ||..o{ WATCHLISTS : is_watched
    USERS ||..o{ NOTIFICATIONS : receives
    USERS |o..o{ API_KEYS : issues
    API_KEYS ||..o{ PARTNER_WATCHLISTS : owns
    VEHICLES ||..o{ PARTNER_WATCHLISTS : is_watched
    USERS |o..o{ AUDIT_EVENTS : performs
```

| Table | Key fields (type) | Purpose and relations |
| --- | --- | --- |
| `users` | `email varchar(320)` unique, `password_hash` (Argon2id), `role`, `status`, `must_change_password bool` | Accounts. The platform role is `consumer` or `platform_admin`. Entity roles come from memberships. |
| `sessions` | `user_id uuid`, `token_hash`, `expires_at`, `revoked_at` | Server-side sessions behind an HttpOnly cookie. |
| `organizations` | `name`, `kind` (workshop/dealership), `registration_number` unique, `emirate`, `status` (pending/approved/rejected) | Workshops and dealerships, reviewed by platform admins. |
| `organization_members` | `organization_id`, `user_id`, `role` (entity_admin/entity_staff), `status` | Joins users to organisations. Unique per organisation and user. |
| `organization_documents` | `organization_id`, `object_key`, `content_type`, `size_bytes`, `deleted_at` | Licence document metadata. MinIO stores the bytes. |
| `vehicles` | `vin varchar(17)` unique and canonical, `make`, `model`, `model_year` | One row per car. |
| `service_records` | `vehicle_id`, `organization_id`, `staff_id`, `service_date date`, `odometer_km int`, `work_codes`, `is_mileage_flagged`, `corrects_record_id` unique | Append-only, enforced by a trigger. A correction links to the record it fixes. |
| `watchlists` | `user_id`, `vehicle_id`, `notifications_enabled` | A consumer watching a VIN. |
| `notifications` | `user_id`, `event_type`, `payload jsonb`, `read_at` | The inbox. Read state is stored, so it follows the user across sessions. |
| `api_keys` | `partner_name`, `key_prefix`, `key_hash`, `revoked_at` | Partner API keys. Only the hash is stored. |
| `partner_watchlists` | `api_key_id`, `vehicle_id`, `label`, `last_checked_at` | VINs a partner watches through the API. |
| `audit_events` | `actor_id`, `action`, `target_type`, `target_id`, `details jsonb` | Who did what and when, for sensitive actions. |

Field-level details and data rules are in [`doc/DATABASE.md`](doc/DATABASE.md).

## Team Information
Every member is a full-stack developer and owns their features end to end (API + UI + tests).

| Member | 42 login | Role | Responsibilities |
| --- | --- | --- | --- |
| Agegnew Mersha | amersha | **Project Manager** + Full-stack Developer | Sprint planning and the Trello board, merging and releasing to `main`. Built the schema and ORM, VIN timeline, service records with mileage flags, corrections, PDF report, advanced search and import/export. |
| Naser Alkhateri | nalkhate | **Product Owner** + Full-stack Developer (Security) | Product scope and acceptance criteria. Built authentication, users and roles, organisations, members and staff, the partner API, security hardening and the legal pages. |
| Veronika Lyubickaya | vlyubick | **Technical Lead / Architect** + Full-stack Developer (DevOps) | Architecture and contracts. Built Docker/Caddy/HTTPS, licence document uploads, WebSocket live updates, notifications, the VIN decoder, CI and backups. |
| Hassan Eltahir | haeltahi | Full-stack Developer (Frontend) + **QA Lead** | Built the app shell, the design system, English/Arabic and right-to-left support, the watchlist, admin review, the entity dashboard and the browser end-to-end tests. |

## Project Management

The team assigns tasks on the Transcendence Trello board and tracks them through `Backlog → To Do → In Progress → Review → Done`. Daily check-ins happen in the team WhatsApp group and in Trello card comments. Review takes place in GitHub pull requests and at a weekly demo. A module is claimed once the team checks every applicable item from the subject. See the [team plan](doc/TEAM.md) for ownership, checks, and weekly goals.

- **Tools:** Trello for the backlog and sprint board (one card per feature, with checklists taken from the subject); GitHub for code, pull requests and reviews; GitHub Actions for CI on every pull request.
- **Work distribution:** each member owns whole features end to end (API, UI and tests). There are 8 cards per person, estimated equally, over three weekly sprints ([`doc/TEAM.md`](doc/TEAM.md)).
- **Communication:** a WhatsApp group for daily coordination, Trello card comments for task decisions, and GitHub pull request comments for code review. A weekly demo closes each sprint.

## Features List

| Feature | What it does | Owner |
| --- | --- | --- |
| VIN lookup and vehicle timeline | Look up any VIN (letters, Arabic-Indic digits and dashes are normalised) and see its service history. Filter by category, date range and mileage warnings, and sort it. | Agegnew |
| VIN decoder | Estimates the make and model year from the VIN itself, offline. When NHTSA vPIC is reachable it adds the model. | Veronika |
| Service records and mileage flags | Approved workshop staff add records. A reading lower than an earlier one is saved but flagged, decided inside one locked transaction. | Agegnew |
| Corrections | A wrong record is never edited. A linked correction explains what it fixes, and the timeline shows both. | Agegnew |
| PDF report | A consumer-safe vehicle history in English and Arabic, with no staff names or private notes. | Agegnew |
| Advanced record search | Workshops search their organisation's records and admins search everything: many filters, six sort columns, pagination, and shareable URLs. | Agegnew |
| CSV/JSON import and export | Export a search or selected rows. Import up to 500 rows after a dry-run check that reports errors per row. | Agegnew |
| Accounts | Sign up, log in and out, edit your profile, change your password. Sessions are server-side, with CSRF protection. | Naser |
| User management and roles | Platform admins create, view, edit, disable and delete users, reset passwords, and change platform and organisation roles. Each role sees its own pages. | Naser (create added by Agegnew) |
| Organisations | Register a workshop or dealership. A platform admin approves or rejects it, and the applicant can fix and resubmit. Admins create, edit and delete organisations. | Naser |
| Members and staff accounts | Entity admins add existing users, create staff accounts with a temporary password, change roles and remove members. | Naser |
| Partner API | Six key-authenticated endpoints with per-key rate limits and their own docs. Admins issue and revoke keys. | Naser |
| Security hardening | Login, signup and password throttling, a new session after a password change, last-admin protection, security headers and a body size limit. | Naser |
| Privacy Policy and Terms of Service | Real, project-specific pages in English and Arabic, linked from every page's footer. | Naser |
| One-command HTTPS deployment | `docker compose up --build -d` starts PostgreSQL, Redis, MinIO, the API and Caddy, runs migrations and the demo seed, and serves everything over HTTPS. | Veronika |
| Licence documents | Upload a PDF, JPEG or PNG with a progress bar, then preview, download or remove it. A business removes its own files while it is under review; after approval only a platform admin can. Files are private and access-checked. | Veronika |
| Live updates | WebSocket over Redis: new records appear on open timelines, and alerts reach watchers, without a refresh. Missed events are caught up after a reconnect. | Veronika |
| Notification centre | Inbox with unread count, mark read/unread/all, synchronised across your sessions. Covers watch alerts and organisation, membership and account events. | Veronika |
| CI, smoke test and backups | GitHub Actions runs backend, frontend, deployment and browser checks on every pull request. Includes a PostgreSQL/MinIO backup and restore drill. | Veronika |
| App shell and design system | Routing, the signed-in sidebar shell, typed API client, error handling, and 23 reusable components with tokens, icons and a live `/design-system` showcase. | Hassan |
| English/Arabic with RTL | Language switcher. Every page is translated, and the whole layout mirrors in Arabic. Western digits are used everywhere. | Hassan |
| Watchlist | Watch any VIN, turn alerts on or off, unwatch. | Hassan |
| Admin review | The flagged-readings queue, the corrections trail, and a filterable audit log. | Hassan |
| Entity dashboard | Organisation totals, your own submissions, and per-staff activity. | Hassan |
| Browser end-to-end tests | A Playwright suite for Chrome, Firefox, Edge and a 375 px phone, run in CI. | Hassan |
| Responsive and accessible UI pass | Colour contrast tokens, focus moves to the first invalid field, reduced motion, modal and pagination fixes. | Hassan (card), finished by Agegnew |

## Modules

**Required: 14 points** (major = 2, minor = 1). We claim **17 points**: 5 majors and 7 minors. Every claimed module was checked against each subject bullet before it was counted. The [module notes](#module-notes) below say how to demonstrate each one.

| Module | Type | Points | Why we chose it | How it is implemented | Who |
| --- | --- | ---: | --- | --- | --- |
| Frameworks for frontend and backend | Major | 2 | A typed component UI and a typed API with generated docs were the fastest safe way for four people to build one app. | React 19 + TypeScript (Vite, React Router) and FastAPI (dependency injection, Pydantic, OpenAPI). | Hassan, Agegnew |
| Real-time features (WebSockets) | Major | 2 | A service record should reach anyone watching that car at once. | Authenticated WSS endpoint, Redis pub/sub fan-out, heartbeats and close codes, and client reconnect with REST catch-up. | Veronika |
| Advanced permissions system | Major | 2 | Consumers, workshop staff, entity admins and platform admins need different powers over shared data. | Platform admins create, view, edit, disable and delete users and change roles. API dependencies check the role and organisation on every request. Routes and navigation differ per role. | Naser |
| Organization system | Major | 2 | Workshops and dealerships are the organisations that publish records. | Registration, approval and rejection, create, edit and delete. Members are added and removed, and staff accounts created. Members create, read and update inside their organisation. | Naser |
| Public API | Major | 2 | Insurers and fleet partners need vehicle history without the UI. | Six endpoints under `/api/partner/v1` (GET, POST, PUT, DELETE), admin-issued hashed keys, per-key rate limits with `Retry-After`, and Swagger plus `doc/PARTNER_API.md`. | Naser |
| ORM | Minor | 1 | The mileage rules need transactions and row locks we can test. | SQLAlchemy 2 models with Alembic migrations, plus a check that the models match the migrations. | Agegnew |
| Right-to-left language support | Minor | 1 | Arabic is essential for a UAE product. | Typed English/Arabic catalogs, `<html dir>` switching without a reload, logical CSS properties enforced by a test, and mirrored icons. | Hassan |
| Advanced search | Minor | 1 | Workshops and admins must find records across many cars. | Server-side filters, six sort columns with stable tie-breakers, page and page size, and the state kept in the URL. | Agegnew |
| File upload and management | Minor | 1 | Businesses prove they are licensed. | PDF, JPEG and PNG checked by type, size and magic bytes on both sides. Private MinIO with access checks, preview, an upload progress bar, and audited removal. | Veronika |
| Support for additional browsers | Minor | 1 | Partners and staff use Firefox and Edge. | The same Playwright suite runs in Chrome, Firefox and Edge in CI. The differences are documented in `doc/BROWSERS.md`. | Hassan |
| Custom design system | Minor | 1 | One consistent, accessible look across many pages. | 23 reusable components (including a VIN plate, odometer readout, stat card, page header and filter toolbar), colour tokens with checked contrast, self-hosted Noto Sans and Noto Sans Arabic, a type scale, 44 local icons, and the `/design-system` showcase. | Hassan |
| Data export and import | Minor | 1 | Workshops move from paper or other systems in bulk. | CSV and JSON export, and import with a dry-run check per row and field. Bulk import runs as one all-or-nothing transaction. | Agegnew |
| **Total** | **5 majors + 7 minors** | **17** | | | |

**Not claimed:**
- The notification minor: the inbox covers watch alerts and organisation, membership and account events, but not every create, update and delete action.
- Three-language i18n: we have English and Arabic only.
- GDPR: its confirmation emails need SMTP, which this demo does not have.
- OAuth, 2FA, monitoring, friends/chat, games.

### Module notes
How each module is built and how to demonstrate it. API details are in [`backend/README.md`](backend/README.md).

**Frameworks (HA-01 + AG-01):** the frontend is in `frontend/` (React 19, Vite, React Router, typed API client in `src/lib/api.ts`). The backend is in `backend/app` (FastAPI routers per area, Pydantic schemas, dependencies for auth and roles). Open `/api/v1/docs` for the generated API reference.

**Advanced permissions (NA-02, Naser):**
1. Sign in as `admin@sijil.demo` and open **Administration → Users**.
2. Create a user (a temporary password is shown once), search and filter by role, then edit, disable, reset the password, change an organisation role, and delete.
3. Sign in as `consumer@sijil.demo` and as `falcon.staff@sijil.demo` to see different navigation. Admin URLs answer **Access denied**.

**Organization system (NA-03, NA-04, Naser):**
1. Sign up, then register a business at `/organizations/register`.
2. As the admin, approve or reject it under **Administration → Organisations**. You can also create, edit and delete organisations there.
3. As the business's entity admin, add a member, create a staff account, change roles and remove a member on the organisation page.
4. Staff then add and correct records. Once approved, a business's name, type and licence number can only be changed by a platform admin.

**Public API (NA-05, Naser):**
1. As the admin, issue a key under **Administration → API keys**.
2. Call `GET /api/partner/v1/vehicles/{vin}` with the `X-API-Key` header, then `POST /api/partner/v1/watches` and `PUT`/`DELETE /api/partner/v1/watches/{id}`.
3. Exceed 60 requests a minute to get 429 with `Retry-After`. Docs are at `/api/partner/v1/docs` and [`doc/PARTNER_API.md`](doc/PARTNER_API.md).

**ORM (AG-01, Agegnew):** models are in `backend/app/models/` and migrations in `backend/alembic/versions/`. `tests/test_schema.py` fails if the models and the migrations ever differ.

**Right-to-left (HA-03, Hassan):** pick **العربية** in the header. The whole layout mirrors (navigation, tables, forms, icons), while VINs, numbers and emails stay left-to-right. Switch back without a reload. See [`doc/I18N.md`](doc/I18N.md).

**Custom design system (HA-02, Hassan):** open `/design-system` (linked in the footer) for every component, colour scale, the type scale and the icons. See [`doc/DESIGN_SYSTEM.md`](doc/DESIGN_SYSTEM.md).


**VIN decoding (VE-09, Veronika; a feature, not a claimed module):** look up `5UXWX7C50BA123456` to see a BMW estimate even without service records. With the vPIC service reachable, the page adds the X3 model and model year 2011. Set `VPIC_ENABLED=false` and recreate the API container to demonstrate the offline result. [VIN decoder API and configuration](backend/README.md#vin-decoding-ve-09)

**File upload and management (VE-03, Veronika):** register a demo business and select a fictional PDF, JPEG or PNG licence document. Use the registration form to preview the file and submit it with visible upload progress. On the organisation page its entity admin can upload, preview, download and, while the business is under review, remove a file. Once it is approved the files are kept as evidence, and only a platform admin removes them. Sign in as `admin@sijil.demo`, open the business in Administration → Organisations, and preview or remove the document. The organisation page shows **Document removed** after removal. PDF preview shows the first page. Download the document to review every page. The archived [MinIO Community Edition](https://github.com/minio/minio) is pinned for this demo and isolated from the host; use a maintained private S3-compatible service for production.

**Notification centre (VE-05, Veronika; a feature, not a claimed module):** open **Notifications** after the VE-04 demo and choose **Unread**, **Mark as read**, **Mark as unread** or **Mark all as read**. A second session for the same user updates without a refresh. To demonstrate creation, update and deletion outside the watchlist, add an existing account to an approved organisation, change its membership, and remove it. That account receives all three notices. See [the API guide](backend/README.md#notification-centre-ve-05) for event and recipient rules.

**Real-time features (VE-04, Veronika):** Sign in as `consumer@sijil.demo` and open VIN `JTMHX01J5M4012345`. This demo account already watches that VIN. In a separate browser session, sign in as `falcon.staff@sijil.demo`, then submit a record for that VIN in **New service record**. The consumer's timeline and notification badge update without a page refresh. Take the consumer window offline, submit another record from the workshop window, then bring the consumer window back online. The socket resubscribes and the timeline and recent notifications catch up through REST. See the [WebSocket contract](contracts/websocket.asyncapi.json).

**Advanced search (AG-06, Agegnew):** workshops and platform admins need to find records across many cars, not one VIN at a time.
- **Pages:** workshop staff search their own organisation's records at `/workshop/records`. Platform admins search every organisation at `/admin/records`.
- **Filters:** part of a VIN, make, model, model year, service date, odometer range, category, work codes, mileage flag, originals or corrections, corrected or not, staff name, and organisation (admins only).
- **Sorting:** six columns, with fixed tie-breakers so a record never appears on two pages or is skipped.
- **Pagination:** page and page size, with the total number of matches.
- **Shareable searches:** the search lives in the URL, so a link, refresh or Back keeps it.
- **Demo:** sign in as workshop staff, filter by make and the mileage flag, sort by odometer, then change page and page size.

**Data export and import (AG-07, Agegnew):** workshops moving from paper or another system need to load their history in bulk, and both workshops and admins need their data out.
- **Export:** the current search (all pages) or only the selected rows, as CSV or JSON.
  - The CSV opens correctly in Excel, including Arabic text, and cells that could run as spreadsheet formulas are neutralised.
  - Every download is written to the audit log.
- **Import:** a CSV or JSON file goes through a check step first. The preview shows errors per row and field (bad VIN, date, work code, duplicates, records already entered) and which rows will get a mileage flag.
  - The import itself is all or nothing: one transaction locks the affected cars in a fixed order, so it can't deadlock with other imports.
  - Each row is saved through the same submission code as the single-record form, so flags are computed the same way.
- **Bulk operations:** importing up to 500 rows at once, and selecting rows on the search page to export them together.
- **Demo:** on `/workshop/records/import`, download the template, check a file that contains errors, fix it and import it. Then export the new records from `/workshop/records`.

**Support for additional browsers (HA-07, Hassan):** Sijil is tested in Chrome, Firefox and Edge, plus a 375 px phone viewport, with one Playwright suite in [`e2e/`](e2e). It covers VIN lookup, sign-up and login, role guards, the watchlist, record submission with mileage flags and corrections, the entity dashboard, the admin pages, search, CSV export and import, the PDF report, the legal pages, keyboard focus and mobile layout. CI runs it against the Compose stack on every pull request. To run it: start the stack, then `cd e2e && npm ci && npx playwright install chromium firefox && E2E_BASE_URL=https://localhost E2E_DEMO_PASSWORD=<SEED_DEMO_PASSWORD> npx playwright test`. Versions, results and known browser differences (native date picker, PDF viewer, Edge under group policy) are in [`doc/BROWSERS.md`](doc/BROWSERS.md).

## Individual Contributions

**Agegnew Mersha (amersha): PM + full-stack**
- **Backend foundation (AG-01):** the FastAPI app, the full schema with Alembic migrations, the append-only trigger on service records, and the demo seed.
- **VIN lookup (AG-02):** VIN normalisation and the consumer timeline API and page.
- **Record submission (AG-03):** one locked transaction per record decides the mileage flag, with concurrency tests.
- **Corrections (AG-04)** linked to their original records.
- **PDF report (AG-05)** in English and Arabic.
- **Advanced search (AG-06)** and **CSV/JSON import and export (AG-07).**
- **Project management (AG-08):** set up the Trello board and cards, ran the weekly plan, merged and released the team's branches to `main`, and kept [`doc/progress.md`](doc/progress.md) current.
- **Release work at the end:**
  - reviewed Naser's cards and fixed what the review found;
  - added admin user creation;
  - finished Hassan's responsive and accessibility card (HA-08) and his final Arabic review (HA-09);
  - signed off every module against the subject.
- **Challenges:**
  - Two workshops submitting for the same car at the same moment could both miss a mileage drop. Locking the vehicle row inside the transaction fixed this, and a concurrency test proves it.
  - Bulk imports could deadlock each other. They now lock cars in a fixed order.
  - Arabic in the PDF needed HarfBuzz shaping and a bundled font.

**Naser Alkhateri (nalkhate): PO + full-stack (security)**
- **Authentication (NA-01):** signup, login, logout and profile, with Argon2id hashing, server-side sessions and CSRF protection.
- **Users and roles (NA-02):** user CRUD, platform and organisation roles, and role-based views.
- **Organisations (NA-03):** registration, admin review, and create/edit/delete with a reject-and-resubmit flow.
- **Members (NA-04):** members and staff accounts with temporary passwords.
- **Partner API (NA-05):** admin-issued keys, per-key rate limiting and partner docs.
- **Security (NA-06):** throttling, session rotation, last-admin locks, admin password resets, security headers and a body limit, with a cross-organisation access test matrix ([`doc/SECURITY.md`](doc/SECURITY.md)).
- **Legal pages (NA-07):** the Privacy Policy and Terms of Service in English and Arabic.
- Also wrote the product scope and acceptance criteria.
- **Challenges:**
  - Two admins removing each other at the same moment could leave an organisation or the platform without an admin. Row locks now make one of them wait.
  - Per-IP limits behind Caddy must see the real client address. uvicorn trusts only Caddy's forwarded headers, so one attacker cannot lock everyone out.

**Veronika Lyubickaya (vlyubick): Tech Lead + full-stack (DevOps)**
- **Architecture (VE-01):** the architecture and the WebSocket contract.
- **Deployment (VE-02):** Docker Compose with Caddy HTTPS and same-origin routing, with automatic migrations and seed.
- **Licence documents (VE-03):** private uploads, preview and audited removal.
- **Live updates (VE-04):** an authenticated WebSocket fan-out over Redis, with recovery after disconnects.
- **Notification centre (VE-05)** with read state that persists across sessions.
- **Documentation (VE-06):** the deployment and database docs.
- **CI and recovery (VE-08):** CI, a fresh-clone HTTPS smoke test, backup and restore, and Compose privilege restrictions.
- **VIN decoder (VE-09)** with optional vPIC enrichment.
- **Challenges:**
  - Live events are not durable, so a client that was offline would miss updates. The client now refetches over REST after every reconnect.
  - Licence files had to stay private, so MinIO is never exposed and every download goes through an authorised API call.

**Hassan Eltahir (haeltahi): full-stack (frontend) + QA lead**
- **App shell (HA-01):** routing and the typed API client.
- **Design system (HA-02):** 17 components and the showcase.
- **English/Arabic (HA-03):** every page translated, with full right-to-left mirroring.
- **Features:** the watchlist (HA-04), admin review and the audit log (HA-05), and the entity dashboard (HA-06).
- **Browser tests (HA-07):** the Playwright suite in Chrome, Firefox and Edge, plus the CI job.
- **Challenges:**
  - Mirroring every page without breaking left-to-right content such as VINs and numbers. Logical CSS properties and a test that rejects physical ones solved it.
  - The browser suite found a 106 px sideways scroll at 375 px, caused by a hidden table header, and a Firefox timing difference. Both were fixed.
  - Edge was blocked by policy on the test PC, so it runs in CI.

## Known limitations

- Our web app gets expected API errors, such as a wrong password, as HTTP 200 with the real status in `X-Sijil-Status`. This keeps Chrome's console clean, but the API access log shows those answers as 200. Other API clients get the real 4xx codes ([SECURITY.md](doc/SECURITY.md)).
- Rate-limit counters live in API process memory. That is correct for the single API container in `compose.yaml`; several replicas would need Redis counters.
- There is no email delivery. New staff accounts, admin-created users and password resets use a temporary password shown once to the admin, and the user must replace it at first sign-in.
- The MinIO Community Edition used for licence files is archived upstream. It is pinned and isolated for this demo; production should use a maintained private S3-compatible service.
- The Arabic text was reviewed by the team against the [UAE glossary](doc/UAE_MARKET.md) (NA-09, HA-09), not by a professional translator.

## Resources and AI use

**References:**
- the official `ft_transcendence` subject v21.2
- [FastAPI](https://fastapi.tiangolo.com/), [SQLAlchemy](https://docs.sqlalchemy.org/), [Alembic](https://alembic.sqlalchemy.org/), [Pydantic](https://docs.pydantic.dev/)
- [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Playwright](https://playwright.dev/)
- [Docker Compose](https://docs.docker.com/compose/), [Caddy](https://caddyserver.com/docs/), [Redis pub/sub](https://redis.io/docs/latest/develop/interact/pubsub/)
- [WCAG 2.1](https://www.w3.org/TR/WCAG21/), [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
- [NHTSA vPIC API](https://vpic.nhtsa.dot.gov/api/), ISO 3779 (VIN structure)

**How AI was used.** Every member used an AI coding assistant. Each person reviewed, tested and can explain every change in their own area. The project also has an AI pull-request review workflow (`.github/workflows/claude-review.yml`) that comments on pull requests; humans decide what is merged.

| Member | Tasks and parts where AI assisted |
| --- | --- |
| Agegnew | Scaffolding the backend and models, the mileage-flag and import transaction logic and their concurrency tests, the PDF layout, search and import/export, merge-conflict resolution, the final code review of NA-03 to NA-07, the HA-08 accessibility pass, the Arabic review of Hassan's pages (HA-09), and drafting the README and progress notes. |
| Naser | The session, CSRF and Argon2id auth code with the signup/login/profile pages (NA-01), the role dependencies, user CRUD API and role-based navigation (NA-02), the organisation registration and approve/reject/resubmit flow (NA-03), the member and staff-account endpoints and pages (NA-04), the partner key model, rate limiter and `doc/PARTNER_API.md` (NA-05), the throttling, session rotation, row-locked last-admin checks and the cross-organisation test matrix (NA-06), first drafts of the Privacy Policy and Terms in both languages (NA-07), and checking the Arabic wording against the UI glossary (NA-09). I wrote the acceptance criteria and reviewed and tested each change. |
| Veronika | The Dockerfiles, Compose and Caddy configuration and startup instructions (VE-02), the document API, storage and upload/preview UI (VE-03), Redis and the WebSocket API with reconnect (VE-04), the notification API and inbox (VE-05), the deployment docs and ERD check (VE-06), the CI workflow, recovery scripts and smoke test (VE-08), and the offline decoder with vPIC integration (VE-09). |
| Hassan | Scaffolding the app shell, routes and typed API client (HA-01), the design-system components and the showcase page (HA-02), moving UI text into the English/Arabic catalogs and the right-to-left checks (HA-03), the watchlist, admin review and entity dashboard pages with their tests (HA-04 to HA-06), and the Playwright specs and CI job (HA-07). Hassan reviewed and tested each change. |

## Further documentation

- [`doc/ARCHITECTURE.md`](doc/ARCHITECTURE.md): layout, data model, HTTP and WebSocket contracts, and security and deployment decisions.
- [`doc/FEATURES.md`](doc/FEATURES.md): product requirements, roles, flows and acceptance checks.
- [`doc/TEAM.md`](doc/TEAM.md): roles, the Trello plan and delivery gates. [`doc/progress.md`](doc/progress.md): card status and module sign-off.
- [`doc/DEPLOYMENT.md`](doc/DEPLOYMENT.md), [`doc/BACKUP.md`](doc/BACKUP.md), [`doc/SECURITY.md`](doc/SECURITY.md), [`doc/PARTNER_API.md`](doc/PARTNER_API.md), [`doc/I18N.md`](doc/I18N.md), [`doc/BROWSERS.md`](doc/BROWSERS.md), [`doc/DESIGN_SYSTEM.md`](doc/DESIGN_SYSTEM.md), [`doc/UAE_MARKET.md`](doc/UAE_MARKET.md).
