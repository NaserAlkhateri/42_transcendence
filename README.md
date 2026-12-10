*This project has been created as part of the 42 curriculum by amersha, haeltahi, nalkhate, vlyubick.*

# Sijil - Vehicle History Platform

## Description
Sijil (سجل, "record") is a UAE-focused vehicle service-history **demo** for the 42 `ft_transcendence` project (subject v21.2). Consumers look up vehicle details and service history by VIN. Approved dealers and workshops submit maintenance and repair records. Partners can read vehicle history and manage their watchlists through a key-protected API. The demo uses fictional data.

### Key features available in this checkout

- VIN lookup, a filterable service timeline, and a vehicle-only PDF report in English and Arabic.
- Business registration, private licence uploads, platform-admin review, account roles, and staff membership management.
- Append-only service history with mileage flags, linked corrections, record search, and CSV/JSON import and export.
- Live timeline and watch alerts over WebSocket, with a notification inbox and cross-session read state. The demo consumer already watches a demo VIN.
- Rate-limited partner API with admin-issued keys for reading vehicle history and managing partner watchlists.

## Read these five files first (contributors)
1. `README.md` - 42 compliance, module points, starting instructions and project conventions.
2. [`doc/ARCHITECTURE.md`](doc/ARCHITECTURE.md) - Repository layout, stack, data model, HTTP/WebSocket contracts, security and deployment decisions.
3. [`doc/FEATURES.md`](doc/FEATURES.md) - Product requirements, roles, flows and acceptance checks.
4. [`doc/TEAM.md`](doc/TEAM.md) - Roles, equally estimated Trello work and three-week delivery gates.
5. [`doc/UAE_MARKET.md`](doc/UAE_MARKET.md) - UAE market rules for UI wording, formats, theme and demo data. Read it before any frontend work.

**Build rule:** Implement the mandatory app and a demonstrable **14 module points** first. Do not claim partial modules. Add tests and documentation as you implement; do not silently alter immutable-history or privacy requirements. Reconcile changes with the PO, PM and Tech Lead.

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

Users join organizations through memberships. Vehicles link to service records, consumer watchlists, and partner watchlists. Corrections link to their original record, and notifications link to the recipient. Organization licence metadata links to the organization and to an object in private storage. See the [PostgreSQL ERD and key field types](doc/DATABASE.md) for all 13 application tables.

## Team Information
Every member is a full-stack developer and owns their features end to end (API + UI + tests) across all three weeks.

| Member | 42 login | Role | Planned work (end to end) |
| --- | --- | --- | --- |
| Agegnew Mersha | amersha | PM + Full-stack Developer | Schema/ORM, VIN timeline, service records + mileage flags, corrections, PDF, advanced search, import/export, sprint coordination |
| Naser Alkhateri | nalkhate | Product Owner + Full-stack Developer (Security) | Auth, users + roles, organizations, members/staff, partner API, security review, policy pages, acceptance |
| Veronika Lyubickaya | vlyubick | Technical Lead/Architect + Full-stack Developer (DevOps) | Architecture, Docker/Caddy/HTTPS, licence document uploads, WebSocket live updates, notifications, VIN decoder, CI/backups |
| Hassan Eltahir | haeltahi | Full-stack Developer (Frontend) + QA Lead | App shell, design system, English/Arabic RTL, watchlist, admin review, entity dashboard, e2e/browser QA |

## Project Management

The team assigns tasks on the Transcendence Trello board and tracks them through `Backlog → To Do → In Progress → Review → Done`. Daily check-ins use Trello or team chat. Review takes place in GitHub pull requests and at a weekly demo. A module is claimed once the team checks every applicable item from the subject. See the [team plan](doc/TEAM.md) for ownership, checks, and weekly goals.

### Actual individual contributions
Each member keeps their own entry up to date as their cards finish.

- **Agegnew (PM + full-stack):**
  - Backend foundation (AG-01): FastAPI app, the full database schema with Alembic migrations, the append-only trigger on service records, and the demo seed.
  - VIN lookup (AG-02): VIN normalisation and the consumer timeline API and page.
  - Record submission (AG-03): one locked transaction per record that decides the mileage flag, with concurrency tests.
  - Corrections (AG-04): each correction is linked to its original record.
  - PDF report (AG-05): consumer-safe, in English and Arabic.
  - Advanced search (AG-06) and CSV/JSON import and export (AG-07), described under "Module notes" below.
  - Project management: set up the Trello board and cards, coordinated the weekly plan, and tracked progress in [`doc/progress.md`](doc/progress.md).
- **Veronika (Technical Lead + full-stack):** VE-02 Docker Compose deployment, Caddy HTTPS and same-origin routing, automatic migrations and demo seed, and deployment documentation.
  - VE-03 private licence document uploads, preview and platform-admin review, with audited removal and role tests.
  - VE-04 authenticated WebSocket fan-out over Redis, live vehicle timeline and watch alerts, and recovery after disconnects.
  - VE-05 notification centre, persistent read/unread state, cross-session badge updates, and notices for relevant business and account changes.
  - VE-06 step-by-step deployment documentation, a verified database ERD, and integration checks for the combined stack.
  - VE-08 CI checks, fresh-clone HTTPS smoke testing, database and licence storage recovery, and Compose privilege restrictions.

## Features and ownership
Each feature has one end-to-end owner (API + UI + tests):
- **Agegnew:** VIN lookup and timeline, service record submission with mileage flags, corrections, PDF report, advanced search, CSV/JSON import/export.
- **Naser:** signup/login/profile, user CRUD and roles, organization registration/approval/CRUD (incl. delete), members and staff accounts, partner API with admin-issued keys, Privacy Policy/Terms.
- **Veronika:** Docker/Caddy/HTTPS, licence document uploads (MinIO), WebSocket live updates, notifications, VIN decoder.
- **Hassan:** app shell and design system, English/Arabic RTL, watchlist, admin review (flags + audit), entity dashboard.
- **Quality and release:** every member tests their own features; Hassan leads e2e and browser QA, Veronika CI and deploy smoke tests, Agegnew concurrency tests, Naser security tests.

## 42 selected modules and points
**Requirement:** at least **14 module points** (major = 2, minor = 1). Extra validated modules may count toward at most **5 bonus points**. These are **planned**, not yet earned.

| Claimed only when complete | Type | Points | Trello |
| --- | --- | ---: | --- |
| Framework for frontend **and** backend (React, FastAPI) | Major | 2 | HA-01, AG-01 |
| Real-time features using WebSockets | Major | 2 | VE-04 |
| Advanced permissions system (user CRUD, roles, role-based views) | Major | 2 | NA-02 |
| Organization system (CRUD, add/remove members) | Major | 2 | NA-03, NA-04 |
| Public API (secured key, rate limit, docs, 5+ endpoints, GET/POST/PUT/DELETE) | Major | 2 | NA-05 |
| ORM | Minor | 1 | AG-01 |
| Right-to-left language support (Arabic, full mirroring) | Minor | 1 | HA-03 |
| Advanced search (filters, sorting, pagination) | Minor | 1 | AG-06 |
| File upload and management (validation, preview, progress, delete, security) | Minor | 1 | VE-03 |
| Support for additional browsers (Firefox and Edge) | Minor | 1 | HA-07 |
| Custom design system (10+ reusable components) | Minor | 1 | HA-02 |
| Complete notification system for create/update/delete | Minor (stretch) | 1 | VE-05 |
| Data export and import (validation; CSV and JSON) | Minor (stretch) | 1 | AG-07 |
| **Total planned** | **5 majors + 8 minors** | **18** | |

**Core target: 16 points** - the five majors (10) plus ORM, RTL, advanced search, file management, additional browsers and custom design system (6). That leaves a 2-point margin above the required 14 if one module is not validated. **Stretch to 18:** full CRUD notifications (+1) and bulk import/export (+1). Watchlist notifications remain a product feature even if the full notification minor is incomplete.

Not claiming: three-language i18n (English + Arabic only), GDPR minor (its confirmation emails conflict with no SMTP), OAuth, 2FA, or Prometheus/Grafana monitoring. Google login may be considered after core delivery. Do not implement friends/chat or a game just to pursue points.

### Module notes
Each module owner adds how their module is built and how to demonstrate it. API details are in [`backend/README.md`](backend/README.md).

**VIN decoding (VE-09, Veronika):** look up `5UXWX7C50BA123456` to see a BMW estimate even without service records. With the vPIC service reachable, the page adds the X3 model and model year 2011. Set `VPIC_ENABLED=false` and recreate the API container to demonstrate the offline result. [VIN decoder API and configuration](backend/README.md#vin-decoding-ve-09)

**File upload and management (VE-03, Veronika):** register a demo business and select a fictional PDF, JPEG or PNG licence document. Use the registration form to preview the file and submit it with visible upload progress. On the organisation page its entity admin can upload, preview and download. Sign in as `admin@sijil.demo`, open the business in Administration → Organisations, and preview or remove the document. The organisation page shows **Document removed** after removal. PDF preview shows the first page. Download the document to review every page. The archived [MinIO Community Edition](https://github.com/minio/minio) is pinned for this demo and isolated from the host; use a maintained private S3-compatible service for production.

**Notification centre (VE-05, Veronika):** open **Notifications** after the VE-04 demo and choose **Unread**, **Mark as read**, **Mark as unread** or **Mark all as read**. A second session for the same user updates without a refresh. To demonstrate creation, update and deletion outside the watchlist, add an existing account to an approved organisation, change its membership, and remove it. That account receives all three notices. See [the API guide](backend/README.md#notification-centre-ve-05) for event and recipient rules.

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

## Mandatory submission checklist
- [ ] Responsive, accessible frontend; backend and database; secure signup/login with salted/hashed passwords.
- [ ] Multi-user concurrency works, with live updates over WebSocket; frontend/backend validation; HTTPS for **all** external API traffic.
- [ ] Docker deployment uses one command; current Chrome works with no JavaScript warnings/errors.
- [ ] `.env` is ignored by Git and `.env.example` is committed with no real secrets.
- [ ] **Privacy Policy** and **Terms of Service** accessible from the UI with accurate non-placeholder content (including how licence documents are stored and who can see them).
- [ ] Git history shows clear commits, task distribution and contributions from all 4 developers.
- [ ] README records real 42 logins, setup details, stack rationale, up-to-date schema/ERD, features, completed modules, module owners, project management and actual individual contributions.
- [ ] Every claimed module demonstrated end-to-end; no incomplete module counted.

## Resources and AI use

For VE-06, AI assisted with documenting setup and integration, checking the ERD against the migrated database, and verifying the deployment steps.

For VE-09, AI assisted with the offline decoder, optional vPIC integration, timeline details and tests.

References: the official `ft_transcendence` subject v21.2; [FastAPI documentation](https://fastapi.tiangolo.com/); [SQLAlchemy](https://docs.sqlalchemy.org/); [Alembic](https://alembic.sqlalchemy.org/); [React](https://react.dev/); [Docker Compose](https://docs.docker.com/compose/); [Caddy](https://caddyserver.com/docs/); [NHTSA vPIC API](https://vpic.nhtsa.dot.gov/api/); ISO 3779 (VIN structure).

For VE-02, AI assisted with drafting the Dockerfiles, Compose and Caddy configuration, the startup instructions, and the deployment checks. For VE-03, it assisted with the document API, storage integration, upload and preview UI, and verification. For VE-04, it assisted with wiring Redis, the authenticated WebSocket API, reconnect and refresh behaviour, and testing. For VE-05, it assisted with the notification API, recipient rules, inbox UI and tests. For VE-08, it assisted with the CI workflow, recovery scripts, smoke test, and validation. Each contributor should be able to explain their implementation and checks during peer evaluation.
