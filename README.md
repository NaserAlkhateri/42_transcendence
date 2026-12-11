*This project has been created as part of the 42 curriculum by amersha, haeltahi, nalkhate, vlyubick.*

# Sijil - Vehicle History Platform

## Description

Sijil (سجل, "record") is a UAE-focused vehicle service-history **demo** built for the 42 `ft_transcendence` project (subject v21.2). Its goal is to make a used car's maintenance history easy to check and hard to fake. Consumers look up a car by its VIN and see its service history. Approved dealers and workshops submit maintenance and repair records. Insurers and fleet partners read the same history through a key-protected API. All data in the demo is fictional.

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

| Tool | Version | Why |
| --- | --- | --- |
| Docker Engine or Docker Desktop, with the Compose v2 plugin | Engine 24 or newer, Compose 2.20 or newer. Tested with Engine 29.4 on Docker Desktop and Ubuntu (WSL 2), and on the GitHub Ubuntu runner. | Runs every service. Python 3.12 and Node.js 24 come inside the images, so nothing else is installed on the host. |
| GNU Make and a POSIX shell | Any recent version (Linux, macOS, or WSL on Windows) | `make` is the single command that starts everything. |
| Free TCP ports `80` and `443` on `127.0.0.1` | | Caddy, the HTTPS entry point, is the only service that publishes ports. |
| Internet access on the first build | | Pulls the base images and the locked dependencies, and compiles the pinned MinIO source. Later builds use the Docker cache. |
| Google Chrome (latest stable) | | The browser the project is evaluated in. Firefox and Edge are supported too. |

### Run the project (one command)

```bash
git clone <repository-url> sijil
cd sijil
make
```

`make` does three things:

1. **Creates `.env`.** If `.env` does not exist, it copies [`.env.example`](.env.example). It then fills the empty `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD` and `SEED_DEMO_PASSWORD` with random 32-character values (the script is [`deploy/env.sh`](deploy/env.sh)). Values you already set are never changed. `.env` is ignored by Git, so no secret ever reaches the repository.
2. **Builds and starts the stack** with `docker compose up --build --detach --wait`. That starts PostgreSQL, Redis, MinIO, a one-off `init` container (database migrations and the demo data), the FastAPI API and Caddy.
3. **Waits until every service is healthy**, then prints the address and the demo password.

Open **https://localhost** in Chrome. Look up VIN `JTMHX01J5M4012345`, then sign in as `consumer@sijil.demo` with the demo password that `make` printed. You can also read it any time with `grep SEED_DEMO_PASSWORD .env`. The footer of every page links to the Privacy Policy and the Terms of Service.

The interactive API references are served over HTTPS as well: the [app API](https://localhost/api/v1/docs) and the [partner API](https://localhost/api/partner/v1/docs).

### Trust the local HTTPS certificate

Caddy creates its own local certificate authority for `https://localhost`. Until your browser trusts it, Chrome shows a certificate warning. To trust it:

```bash
make ca      # copies the root certificate to sijil-local-ca.crt (ignored by Git)
curl --cacert sijil-local-ca.crt https://localhost/health   # {"status":"ok","database":"ok"}
```

In Chrome, open `chrome://certificate-manager` (**Settings > Privacy and security > Security > Manage certificates**) and import `sijil-local-ca.crt` as a trusted certificate under **Installed by you** (older versions: the **Authorities** tab, then tick "Trust this certificate for identifying websites"). Reload https://localhost: the address bar now shows a secure connection. Plain `http://localhost` always redirects to HTTPS. Firefox keeps its own certificate store, so import the file there too (Settings > Privacy & Security > Certificates > View Certificates > Authorities).

### Make targets

| Command | What it does |
| --- | --- |
| `make` / `make all` / `make up` | Create `.env` if needed, build the images, start everything and wait until it is healthy. |
| `make down` | Stop and remove the containers and networks. The data (database, licence files, local CA) is kept. |
| `make stop` / `make restart` | Stop the containers without removing them / restart them. |
| `make ps` / `make logs` | Show the state of every service / follow their logs. |
| `make ca` | Copy the local HTTPS root certificate to `sijil-local-ca.crt`. |
| `make clean` | `down`, and also remove the images built for this project. The data is kept. |
| `make fclean` | `clean`, and also delete the data volumes, so the next `make` starts from an empty database. `.env` is kept, because it may hold your own settings. |
| `make re` | `fclean`, then `make` again: a clean rebuild from scratch. |
| `make env` | Only create or complete `.env`. |
| `make help` | List the targets. |

### Configuration (`.env`)

Every variable is listed in [`.env.example`](.env.example). `make` fills the three passwords for you, and the defaults suit the local demo.

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | random, generated by `make` | Password of the PostgreSQL role. A database volume keeps the password it was created with, so change it only together with `make fclean`. |
| `MINIO_ROOT_PASSWORD` | random, generated by `make` | MinIO root password (at least 8 characters). |
| `SEED_DEMO_PASSWORD` | random, generated by `make` | The password of every demo account. |
| `SEED_DEMO_DATA` | `true` | Load the fictional demo data. `false` gives an empty database with the schema applied. |
| `SEED_PARTNER_API_KEY` | empty | Optional demo partner key, in the form `sjl_<8 hex digits>_<secret of 32+ characters>`. Leave it empty and issue keys from the admin page instead. |
| `VPIC_ENABLED` | `true` | Ask NHTSA vPIC for missing vehicle details. `false` keeps all VIN decoding offline. |
| `SIJIL_HOST` | `localhost` | The host name Caddy serves. |
| `SIJIL_BIND_IP` | `127.0.0.1` | The host interface that ports 80 and 443 bind to. |
| `SIJIL_PROXY_SUBNET` | `172.30.252.0/24` | The private network shared by Caddy and the API. Change it if Docker reports an overlapping address pool. |
| `MAX_REQUEST_BYTES` | `1000000` | The largest JSON request body the API accepts. |

### Demo accounts and data

Every demo account uses `SEED_DEMO_PASSWORD` from `.env`. All names, companies and VINs are fictional.

| Account | Role |
| --- | --- |
| `admin@sijil.demo` | Platform admin |
| `consumer@sijil.demo` | Consumer. Already watches `JTMHX01J5M4012345`. |
| `falcon.admin@sijil.demo` / `falcon.staff@sijil.demo` | Falcon Bay Auto Care (approved workshop, Dubai): entity admin / staff |
| `oasis.admin@sijil.demo` / `oasis.staff@sijil.demo` | Oasis Line Motors (approved dealership, Abu Dhabi): entity admin / staff |
| `sanddune.admin@sijil.demo` | Sand Dune Garage (pending, Sharjah, cannot submit records): entity admin |

| VIN | Car | History |
| --- | --- | --- |
| `JTMHX01J5M4012345` | 2021 Toyota Land Cruiser | Clean history |
| `JN8AY2NY4K9012345` | 2019 Nissan Patrol | A flagged mileage drop |
| `JTNBK3EK6N3012345` | 2022 Toyota Camry | A correction |
| `MDHBN7AD0P0012345` | 2023 Nissan Sunny | No history (try "Watch") |
| `5UXWX7C50BA123456` | BMW (decoded from the VIN) | No history; shows the VIN decoder |

### Running the tests

The stack does not have to be running for the backend and frontend tests.

```bash
# Run each block from the repository root.

# Backend: pytest against a throwaway PostgreSQL 16 container (needs Docker and uv)
(cd backend && uv sync --python 3.12 && uv run pytest)

# Frontend: lint, unit tests, type check and production build (needs Node.js 24)
(cd frontend && npm ci && npm run lint && npm test && npm run build)

# Browser end-to-end tests: Chrome, Firefox, Edge and a 375 px phone, against the running stack.
# The e2e override raises the per-IP sign-in limits, because every test signs in from one address.
COMPOSE_FILE=compose.yaml:e2e/compose.e2e.yaml make up
export E2E_BASE_URL=https://localhost E2E_DEMO_PASSWORD="$(sed -n 's/^SEED_DEMO_PASSWORD=//p' .env)"
(cd e2e && npm ci && npx playwright install chromium firefox && npx playwright test)
```

The Edge tests drive an installed Microsoft Edge (`npx playwright install msedge` adds it on Linux). Without Edge, choose the other browsers: `npx playwright test --project=chromium --project=firefox --project=mobile-chromium`.

Tests never contain fixed passwords: test accounts get random passwords at run time, and the e2e suite reads the demo password from your `.env`. GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs all of this on every pull request. It also runs a clean-checkout deployment and a PostgreSQL/MinIO backup and restore drill ([`deploy/test_deployment.py`](deploy/test_deployment.py)).

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| `make` cannot reach Docker | Start Docker Desktop or the Docker daemon, then check `docker version` and `docker compose version`. |
| `Set POSTGRES_PASSWORD in .env` | `.env` has an empty secret. Run `make env` (or plain `make`), which fills it. |
| A port is already in use | Free ports 80 and 443. With rootless Docker, ports below 1024 also need `net.ipv4.ip_unprivileged_port_start=80`. |
| Docker reports an overlapping address pool | Set `SIJIL_PROXY_SUBNET` in `.env` to an unused range, for example `10.89.252.0/24`. |
| `init` exits with an error | Run `docker compose logs init db minio`. `init` exiting with code 0 is expected. |
| The API cannot connect after a password change | A database volume keeps its first password. Put the old value back, or run `make fclean` to start over. |
| The browser rejects the certificate | Run `make ca` and trust the file again. `make fclean` creates a new local CA. |
| Live updates do not arrive | Run `docker compose logs api redis caddy`. The signed-in browser must connect to `wss://localhost/api/v1/ws`. |

### Backup and restore

A complete backup pairs a PostgreSQL dump with an archive of the MinIO volume, because PostgreSQL holds the licence metadata and MinIO holds the file bytes. The `backups/` folder is ignored by Git.

```bash
snapshot="backups/sijil-$(date -u +%Y%m%dT%H%M%SZ)"
docker compose stop api minio
sh deploy/backup.sh backup "$snapshot"      # postgres.dump, minio.tar.gz and SHA256SUMS
docker compose up -d

# Restore into a fresh Compose project (the script refuses an existing one)
COMPOSE_PROJECT_NAME=sijil-recovery sh deploy/backup.sh restore "$snapshot"
COMPOSE_PROJECT_NAME=sijil-recovery SEED_DEMO_DATA=false docker compose up --build -d
```

### Hosted HTTPS (optional)

On a server, use a fresh volume with `SEED_DEMO_DATA=false`. Set `SIJIL_HOST` to the public DNS name and `SIJIL_BIND_IP` to the public interface, make ports 80 and 443 reachable, then run `make`. Caddy then obtains a publicly trusted certificate on its own.

## Technical Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React 19, TypeScript 5.8, Vite 6, React Router 7 | Reusable typed components and typed API calls let four people build one UI safely. Vite builds the single-page app, and React Router gives each role its own routes. |
| Styling | Tailwind CSS 4 and our own design system | Utility classes on top of shared design tokens (colours, type scale, spacing) keep every page consistent. Only logical properties are used, so the same classes work right to left. |
| Backend | FastAPI, Pydantic 2, Uvicorn (Python 3.12) | One framework serves REST, WebSockets and generated OpenAPI documentation. Pydantic validates every request body on the server. |
| Database | PostgreSQL 16 | Foreign keys, unique constraints, triggers and row locks. The mileage rules need a locked, transactional check, and service history is kept append-only by a trigger. JSONB stores notification and audit details. |
| ORM and migrations | SQLAlchemy 2 and Alembic | Typed models with versioned migrations, plus a test that fails if the models and the migrations ever differ. |
| Live updates | WebSockets and Redis 8 pub/sub | Redis distributes events between API processes. PostgreSQL keeps the data, so a client catches up over REST after a reconnect. |
| File storage | MinIO (pinned and built from source) | Licence files stay private on their own volume. PostgreSQL stores their metadata, and FastAPI authorises every upload and download. |
| HTTPS and serving | Caddy 2.11 | Serves the built SPA and proxies the API and WebSocket on one HTTPS origin, with automatic local certificates and an HTTP-to-HTTPS redirect. |
| Deployment | Docker Compose and GNU Make | The whole application starts with `make`. |
| Other libraries | argon2-cffi (password hashing), fpdf2 and uharfbuzz (PDF reports with shaped Arabic text), pdf.js (PDF previews), Pillow and pypdf (upload checks), httpx (NHTSA vPIC) | |
| Testing | pytest with testcontainers, Vitest with Testing Library, Playwright | Backend, frontend and browser tests, all run in CI. |

### Architecture

```text
Browser / partner system
          |
      HTTPS / WSS
          |
        Caddy ---------- serves the React build
          |
       FastAPI ---------- optional HTTPS ----> NHTSA vPIC
       /   |   \
PostgreSQL Redis MinIO
```

- Only Caddy publishes host ports. PostgreSQL, Redis and MinIO sit on an internal network and are never reachable from the host.
- FastAPI is the only component that authorises access to the database or to stored files. MinIO buckets are private, and downloads go through an authorised API route.
- A change is committed to PostgreSQL before its live event is published, so a dropped socket never loses data.

```text
backend/    FastAPI app: api/ (routers), auth/, core/, models/ (SQLAlchemy), schemas/ (Pydantic),
            services/ (business transactions), reports/ (PDF), seed.py; alembic/ migrations; tests/
frontend/   React app: pages/, components/ui/ (design system), i18n/ (English and Arabic),
            live/ (WebSocket client), lib/ (typed API client and validation), routes/ (guards)
e2e/        Playwright suite for Chrome, Firefox, Edge and a phone viewport
deploy/     Caddy and MinIO images, init, env and backup scripts, deployment test
contracts/  The WebSocket contract (AsyncAPI)
compose.yaml, Makefile, .env.example
```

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

**Data rules:**
- A PostgreSQL trigger refuses `UPDATE` and `DELETE` on service records. A mistake is fixed with a linked correction, never by editing.
- The mileage check locks the vehicle row before saving a record, so two workshops saving at the same moment cannot both miss a mileage drop.
- Removing an organisation or a staff account clears the foreign key, but the record and the stored names stay.
- A notification is committed in the same transaction as the change that caused it.

## Team Information

Every member is a full-stack developer and owns their features end to end (API, UI and tests).

| Member | 42 login | Role | Responsibilities |
| --- | --- | --- | --- |
| Agegnew Mersha | amersha | **Project Manager** + Full-stack Developer | Sprint planning and the Trello board, merging and releasing to `main`. Built the schema and ORM, VIN timeline, service records with mileage flags, corrections, PDF report, advanced search and import/export. |
| Naser Alkhateri | nalkhate | **Product Owner** + Full-stack Developer (Security) | Product scope and acceptance criteria. Built authentication, users and roles, organisations, members and staff, the partner API, security hardening and the legal pages. |
| Veronika Lyubickaya | vlyubick | **Technical Lead / Architect** + Full-stack Developer (DevOps) | Architecture and contracts. Built Docker/Caddy/HTTPS, licence document uploads, WebSocket live updates, notifications, the VIN decoder, CI and backups. |
| Hassan Eltahir | haeltahi | Full-stack Developer (Frontend) + **QA Lead** | Built the app shell, the design system, English/Arabic and right-to-left support, the watchlist, admin review, the entity dashboard and the browser end-to-end tests. |

## Project Management

- **Organisation:** the work was split into 32 Trello cards, 8 per person and estimated equally (36 points each), over three weekly sprints. Each member owns whole features end to end, so nobody waits on a separate "backend person" or "frontend person". Cards move through `Backlog → To Do → In Progress → Review → Done`, and each card has a checklist taken from the subject.
- **Meetings:** a short daily check-in in the team chat, and a weekly demo that closes each sprint and sets the next week's goals.
- **Review:** every change goes through a GitHub pull request. CI must be green, and a teammate reviews it before it is merged. The Product Owner signs off a module only once every applicable subject item has been checked.
- **Tools:** Trello for the backlog and the sprint board; GitHub for code, pull requests and reviews; GitHub Actions for CI on every pull request.
- **Communication:** a WhatsApp group for daily coordination, Trello card comments for task decisions, and GitHub pull request comments for code review.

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
| One-command HTTPS deployment | `make` starts PostgreSQL, Redis, MinIO, the API and Caddy, runs migrations and the demo seed, and serves everything over HTTPS. | Veronika (Makefile by Agegnew) |
| Licence documents | Upload a PDF, JPEG or PNG with a progress bar, then preview, download or remove it. A business removes its own files while it is under review; after approval only a platform admin can. Files are private and access-checked. | Veronika |
| Live updates | WebSocket over Redis: new records appear on open timelines, and alerts reach watchers, without a refresh. Missed events are caught up after a reconnect. | Veronika |
| Notification centre | Inbox with unread count, mark read/unread/all, synchronised across your sessions. Covers watch alerts and organisation, membership and account events. | Veronika |
| CI, smoke test and backups | GitHub Actions runs backend, frontend, deployment and browser checks on every pull request. Includes a PostgreSQL/MinIO backup and restore drill. | Veronika |
| App shell and design system | Routing, the signed-in sidebar shell, typed API client, error handling, and 23 reusable components with tokens, icons and a live `/design-system` showcase. | Hassan (redesign by Agegnew) |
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
| Public API | Major | 2 | Insurers and fleet partners need vehicle history without the UI. | Six endpoints under `/api/partner/v1` (GET, POST, PUT, DELETE), admin-issued hashed keys, per-key rate limits with `Retry-After`, and Swagger documentation plus the [partner API reference](#partner-api-reference) below. | Naser |
| ORM | Minor | 1 | The mileage rules need transactions and row locks we can test. | SQLAlchemy 2 models with Alembic migrations, plus a check that the models match the migrations. | Agegnew |
| Right-to-left language support | Minor | 1 | Arabic is essential for a UAE product. | Typed English/Arabic catalogs, `<html dir>` switching without a reload, logical CSS properties enforced by a test, and mirrored icons. | Hassan |
| Advanced search | Minor | 1 | Workshops and admins must find records across many cars. | Server-side filters, six sort columns with stable tie-breakers, page and page size, and the state kept in the URL. | Agegnew |
| File upload and management | Minor | 1 | Businesses prove they are licensed. | PDF, JPEG and PNG checked by type, size and magic bytes on both sides. Private MinIO with access checks, preview, an upload progress bar, and audited removal. | Veronika |
| Support for additional browsers | Minor | 1 | Partners and staff use Firefox and Edge. | The same Playwright suite runs in Chrome, Firefox and Edge in CI. The differences are documented in [Browser support](#browser-support). | Hassan |
| Custom design system | Minor | 1 | One consistent, accessible look across many pages. | 23 reusable components (including a VIN plate, odometer readout, stat card, page header and filter toolbar), colour tokens with checked contrast, self-hosted Noto Sans and Noto Sans Arabic, a type scale, 44 local icons, and the `/design-system` showcase. | Hassan (redesign by Agegnew) |
| Data export and import | Minor | 1 | Workshops move from paper or other systems in bulk. | CSV and JSON export, and import with a dry-run check per row and field. Bulk import runs as one all-or-nothing transaction. | Agegnew |
| **Total** | **5 majors + 7 minors** | **17** | | | |

**Not claimed:**
- The notification minor: the inbox covers watch alerts and organisation, membership and account events, but not every create, update and delete action.
- Three-language i18n: we have English and Arabic only.
- GDPR: its confirmation emails need SMTP, which this demo does not have.
- OAuth, 2FA, monitoring, friends/chat, games.

### Module notes

How each module is built and how to demonstrate it. The app API reference is at `/api/v1/docs`.

**Frameworks (HA-01 + AG-01):** the frontend is in `frontend/` (React 19, Vite, React Router, typed API client in `src/lib/api.ts`). The backend is in `backend/app` (FastAPI routers per area, Pydantic schemas, dependencies for auth and roles). Open `/api/v1/docs` for the generated API reference.

**Real-time features (VE-04, Veronika):**
1. Sign in as `consumer@sijil.demo` and open VIN `JTMHX01J5M4012345`. This demo account already watches that VIN.
2. In a separate browser session, sign in as `falcon.staff@sijil.demo` and submit a record for that VIN in **New service record**. The consumer's timeline and notification badge update without a page refresh.
3. Take the consumer window offline, submit another record from the workshop window, then bring the consumer window back online. The socket resubscribes, and the timeline and recent notifications catch up through REST.
- The socket checks the exact same-origin `Origin` and the session cookie, and rechecks the session on every heartbeat. Messages carry no notes, staff names or notification bodies. Small frames, subscription limits and bounded queues protect the relay. The message contract is in [`contracts/websocket.asyncapi.json`](contracts/websocket.asyncapi.json).

**Advanced permissions (NA-02, Naser):**
1. Sign in as `admin@sijil.demo` and open **Administration → Users**.
2. Create a user (a temporary password is shown once), search and filter by role, then edit, disable, reset the password, change an organisation role, and delete.
3. Sign in as `consumer@sijil.demo` and as `falcon.staff@sijil.demo` to see different navigation. Admin URLs answer **Access denied**, and the API answers 403.

**Organization system (NA-03, NA-04, Naser):**
1. Sign up, then register a business at `/organizations/register`.
2. As the admin, approve or reject it under **Administration → Organisations**. You can also create, edit and delete organisations there.
3. As the business's entity admin, add a member, create a staff account, change roles and remove a member on the organisation page.
4. Staff then add and correct records. Once a business is approved, only a platform admin can change its name, type and licence number.

**Public API (NA-05, Naser):**
1. As the admin, issue a key under **Administration → API keys**. It is shown once.
2. Call `GET /api/partner/v1/vehicles/{vin}` with the `X-API-Key` header, then `POST /api/partner/v1/watches` and `PUT`/`DELETE /api/partner/v1/watches/{id}`.
3. Send more than 60 requests in a minute to get 429 with `Retry-After`. The interactive docs are at `/api/partner/v1/docs`, and the [partner API reference](#partner-api-reference) is below.

**ORM (AG-01, Agegnew):** models are in `backend/app/models/` and migrations in `backend/alembic/versions/`. `tests/test_schema.py` fails if the models and the migrations ever differ.

**Right-to-left (HA-03, Hassan):** pick **العربية** in the header. The whole layout mirrors (navigation, tables, forms, icons), while VINs, numbers and emails stay left to right. Switch back without a reload.
- The language comes from `?lang=ar` in the address, then the saved choice, then the browser's languages, then English.
- Every string is in typed catalogs (`frontend/src/i18n/messages/`, English and Arabic side by side). `tsc` fails if an Arabic key is missing, and a test fails on an empty or untranslated message.
- Only logical CSS utilities are used (`ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`). A test walks every source file and fails on a physical `left`/`right` class. Directional icons flip automatically.
- Western digits are used in both languages, and dates are always day first.

**Advanced search (AG-06, Agegnew):** workshops and platform admins need to find records across many cars, not one VIN at a time.
- **Pages:** workshop staff search their own organisation's records at `/workshop/records`. Platform admins search every organisation at `/admin/records`.
- **Filters:** part of a VIN, make, model, model year, service date, odometer range, category, work codes, mileage flag, originals or corrections, corrected or not, staff name, and organisation (admins only).
- **Sorting:** six columns, with fixed tie-breakers so a record never appears on two pages or is skipped.
- **Pagination:** page and page size, with the total number of matches.
- **Shareable searches:** the search lives in the URL, so a link, refresh or Back keeps it.
- **Demo:** sign in as workshop staff, filter by make and the mileage flag, sort by odometer, then change page and page size.

**File upload and management (VE-03, Veronika):**
1. Register a demo business and select a fictional PDF, JPEG or PNG licence document. The registration form previews the file and shows upload progress.
2. On the organisation page, the entity admin can upload, preview, download and, while the business is under review, remove a file. Once it is approved the files are kept as evidence, and only a platform admin removes them.
3. Sign in as `admin@sijil.demo`, open the business in **Administration → Organisations**, and preview or remove the document. The organisation page then shows **Document removed**.
- Files are checked by type, size (5 MiB) and magic bytes in the browser and again on the server. MinIO is never exposed: clients never see storage keys or public links, and every download checks the session, the role and the organisation. PDF preview shows the first page; download the file to see every page.

**Data export and import (AG-07, Agegnew):** workshops moving from paper or another system need to load their history in bulk, and both workshops and admins need their data out.
- **Export:** the current search (all pages) or only the selected rows, as CSV or JSON. The CSV opens correctly in Excel, including Arabic text, and cells that could run as spreadsheet formulas are neutralised. Every download is written to the audit log.
- **Import:** a CSV or JSON file goes through a check step first. The preview shows errors per row and field (bad VIN, date, work code, duplicates, records already entered) and which rows will get a mileage flag. The import itself is all or nothing: one transaction locks the affected cars in a fixed order, so it cannot deadlock with other imports. Each row goes through the same submission code as the single-record form.
- **Bulk operations:** import up to 500 rows at once, and select rows on the search page to export them together.
- **Demo:** on `/workshop/records/import`, download the template, check a file that contains errors, fix it and import it. Then export the new records from `/workshop/records`.

**Support for additional browsers (HA-07, Hassan):** see [Browser support](#browser-support) below.

**Custom design system (HA-02, Hassan; redesign by Agegnew):** open `/design-system` (linked in the footer) for every component, colour scale, the type scale and the icons.
- **Components (23):** Button, IconButton, TextField, Field, Textarea, Select, Checkbox, Alert, FormAlert, Badge, Card, Modal, Table, Pagination, EmptyState, Icon, Spinner, PageHeader, StatCard, Toolbar, VinPlate, OdometerReadout and Avatar, in `frontend/src/components/ui/`.
- **Colour palette:** brand, ink, sand, gulf, success, warning, danger and info scales, with text contrast of at least 4.5:1 checked by a test.
- **Typography and icons:** self-hosted Noto Sans and Noto Sans Arabic with a fixed type scale, and 44 local SVG icons. Nothing loads from a CDN.

**VIN decoding (VE-09, Veronika; a feature, not a claimed module):** look up `5UXWX7C50BA123456` to see a BMW estimate even without service records. With vPIC reachable, the page adds the X3 model and model year 2011. Only the normalised VIN is sent to vPIC. A timeout or `VPIC_ENABLED=false` leaves the offline estimate.

**Notification centre (VE-05, Veronika; a feature, not a claimed module):** open **Notifications** after the real-time demo and choose **Unread**, **Mark as read**, **Mark as unread** or **Mark all as read**. A second session for the same user updates without a refresh. Records, corrections and imports notify the VIN's watchers. Registrations notify platform admins. Organisation edits and review decisions notify its members. Membership and account changes notify the affected account.

## Partner API reference

- **Base URL:** `https://localhost/api/partner/v1`, HTTPS only. Interactive docs: `/api/partner/v1/docs`.
- **Key:** a platform admin issues it under **Administration → API keys**. It looks like `sjl_1a2b3c4d_…` and is shown once. Send it in the `X-API-Key` header on every request. Only a SHA-256 hash of the secret part is stored. A revoked key stops working on the next call.
- **Read-only for history:** no partner call can create, change or delete a service record. `POST`, `PUT` and `DELETE` act only on the partner's own watchlist. Responses never contain owner, staff or customer data.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/vehicles/{vin}` | Summary: make, model, year, record counts, latest service date and odometer reading |
| GET | `/vehicles/{vin}/history` | Every service record, newest first |
| GET | `/watches` | Your watched VINs, and how many records arrived since you last checked |
| POST | `/watches` | Watch a VIN, with an optional `label` such as a policy number |
| PUT | `/watches/{id}` | Replace a watch's `label`. `mark_checked: true` marks everything so far as seen. |
| DELETE | `/watches/{id}` | Stop watching |

```bash
KEY='<the key from Administration → API keys>'
curl -k -H "X-API-Key: $KEY" https://localhost/api/partner/v1/vehicles/JN8AY2NY4K9012345
curl -k -X POST -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"vin": "JTMHX01J5M4012345", "label": "Policy 2026-00417"}' https://localhost/api/partner/v1/watches
```

(`-k` skips certificate checks; use `--cacert sijil-local-ca.crt` after `make ca` instead.)

- **Rate limits:** 60 requests a minute per key. Every response carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`. Over the limit the answer is `429 rate_limited` with `Retry-After`. Failed authentication is limited per client address.
- **Errors** have one shape, `{"error": {"code": "...", "message": "..."}}`: 401 `missing_api_key` or `invalid_api_key`, 404 `vehicle_not_found` or `watch_not_found`, 409 `already_watching` or `watch_limit_reached` (500 VINs per key), 422 `invalid_vin` or `validation_error`, 429 `rate_limited`.

## Security

- **Passwords** are hashed with **Argon2id** (salted, RFC 9106 parameters) and must be 10 to 128 characters long. Login answers the same way for an unknown email, a wrong password and a disabled account.
- **Sessions** are server-side: a random 256-bit token in an HttpOnly, Secure, SameSite=Lax cookie, stored only as a hash. A password change starts a new session and ends every other one. Temporary passwords (new staff, admin resets) must be replaced at the first sign-in.
- **CSRF:** every `POST`, `PUT`, `PATCH` and `DELETE` under `/api/v1` needs an `X-CSRF-Token` header that matches the CSRF cookie. The token changes at sign-in.
- **Validation on both sides:** every form checks its fields in the browser before calling the API (`frontend/src/lib/validation.ts`), and every request body is a Pydantic model with bounded strings, lists and enums. VINs are normalised and validated on the server. Database access uses bound parameters, so SQL injection attempts are only data. React escapes all output, so a name like `<img onerror=…>` is shown as text.
- **Throttling:** 30 login attempts per IP per 15 minutes; 10 failed logins per email, after which that email is locked for the window; 10 signups per IP per hour; and the partner API limits above. Answers over a limit are 429 with `Retry-After`.
- **Authorisation:** every protected route checks the role and the organisation on the server. A cross-organisation test calls every organisation route as another organisation's admin and expects 403. There is always at least one platform admin and one entity admin per organisation, and row locks stop two admins from removing each other at the same moment.
- **HTTPS everywhere:** Caddy redirects HTTP to HTTPS and adds HSTS, a Content Security Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy`. JSON bodies over 1 MB are refused.
- **Secrets:** all credentials live in `.env`, which Git ignores; `.env.example` only lists the names. Tests and CI generate their own random passwords at run time. The API, `init` and MinIO containers run without Linux capabilities and with `no-new-privileges`, and only Caddy publishes ports.
- **Clean browser console:** Chrome logs every 4xx response as a console error, even when the page handles it, such as a wrong password. The SPA therefore sends `X-Sijil-Soft-Errors: 1`, and for those requests only the API returns 4xx answers as `200` with the real status in `X-Sijil-Status`. The check itself is unchanged, and the client acts on the real status. Every other client (curl, Swagger, the partner API) gets the real status codes.

## Browser support

Chrome is required by the subject. Sijil also supports **Firefox** and **Microsoft Edge**, plus phones. One Playwright suite in [`e2e/`](e2e) runs unchanged in all of them against the full Compose stack in CI. It covers VIN lookup, sign-up and login, role guards, the watchlist, records with mileage flags and corrections, the entity dashboard, the admin pages, search, CSV export and import, the PDF report, licence uploads, live WebSocket notices, the legal pages, the Arabic layout, keyboard focus and the phone layout. A fixture fails any test whose page logs a console error or warning.

| Browser | Engine | Tested with |
| --- | --- | --- |
| Google Chrome | Blink | Chrome stable and Playwright Chromium |
| Mozilla Firefox | Gecko | Playwright Firefox |
| Microsoft Edge | Blink | Edge stable (CI) |
| Phones | Blink | Chromium at 375 x 812 px |

The latest CI run passed all 119 browser tests: 38 in each of Chrome, Firefox and Edge, and 5 on the phone viewport.

**Known browser differences and limitations:**
- **Date fields** use the native `<input type="date">`. Chrome, Edge and Firefox each show their own calendar, and the display format follows the browser's locale. The value sent to the API is always ISO `YYYY-MM-DD`, and dates shown by Sijil are always day first.
- **PDF report:** the download link saves the file in every browser. Opening it afterwards uses each browser's own viewer, which can render the Arabic text slightly differently. The file is the same.
- **File inputs:** the "Choose file" and "No file selected" texts come from the browser and the OS language, not from Sijil.
- **Scrollbars** look different in Firefox and Chromium-based browsers. Wide tables scroll inside their own box and never widen the page.
- **Local HTTPS:** Firefox keeps its own certificate store, so the local root certificate has to be imported there as well (see [Trust the local HTTPS certificate](#trust-the-local-https-certificate)).
- **Edge on managed Windows:** a group policy that forbids remote debugging stops Playwright from driving Edge. That is why the Edge tests run in CI. Edge itself works normally.
- **Safari** is not tested and not claimed.

## Individual Contributions

**Agegnew Mersha (amersha): PM + full-stack**
- **Backend foundation (AG-01):** the FastAPI app, the full schema with Alembic migrations, the append-only trigger on service records, and the demo seed.
- **VIN lookup (AG-02):** VIN normalisation and the consumer timeline API and page.
- **Record submission (AG-03):** one locked transaction per record decides the mileage flag, with concurrency tests.
- **Corrections (AG-04)** linked to their original records.
- **PDF report (AG-05)** in English and Arabic.
- **Advanced search (AG-06)** and **CSV/JSON import and export (AG-07).**
- **Project management (AG-08):** set up the Trello board and cards, ran the weekly plan, merged and released the team's branches to `main`, and kept the progress notes current.
- **Release work at the end:**
  - reviewed Naser's cards and fixed what the review found;
  - added admin user creation;
  - finished Hassan's responsive and accessibility card (HA-08) and his final Arabic review (HA-09);
  - redesigned the UI: the sidebar app shell, the extended design system (23 components) and every page restyled on it;
  - added the Makefile and the random-secret `.env` setup;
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
- **Security (NA-06):** throttling, session rotation, last-admin locks, admin password resets, security headers and a body limit, with a cross-organisation access test matrix.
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
- **Documentation (VE-06):** the deployment, recovery and database documentation (now part of this README).
- **CI and recovery (VE-08):** CI, a fresh-clone HTTPS smoke test, backup and restore, and Compose privilege restrictions.
- **VIN decoder (VE-09)** with optional vPIC enrichment.
- **Challenges:**
  - Live events are not durable, so a client that was offline would miss updates. The client now refetches over REST after every reconnect.
  - Licence files had to stay private, so MinIO is never exposed and every download goes through an authorised API call.

**Hassan Eltahir (haeltahi): full-stack (frontend) + QA lead**
- **App shell (HA-01):** routing and the typed API client.
- **Design system (HA-02):** the first 17 components and the showcase.
- **English/Arabic (HA-03):** every page translated, with full right-to-left mirroring.
- **Features:** the watchlist (HA-04), admin review and the audit log (HA-05), and the entity dashboard (HA-06).
- **Browser tests (HA-07):** the Playwright suite in Chrome, Firefox and Edge, plus the CI job.
- **Challenges:**
  - Mirroring every page without breaking left-to-right content such as VINs and numbers. Logical CSS properties and a test that rejects physical ones solved it.
  - The browser suite found a 106 px sideways scroll at 375 px, caused by a hidden table header, and a Firefox timing difference. Both were fixed.
  - Edge was blocked by policy on the test PC, so it runs in CI.

## Known limitations

- Our web app gets expected API errors, such as a wrong password, as HTTP 200 with the real status in `X-Sijil-Status` (see [Security](#security)). This keeps Chrome's console clean, but the API access log shows those answers as 200. Other API clients get the real 4xx codes.
- Rate-limit counters live in API process memory. That is correct for the single API container in `compose.yaml`; several replicas would need Redis counters.
- There is no email delivery. New staff accounts, admin-created users and password resets use a temporary password shown once to the admin, and the user must replace it at the first sign-in.
- The MinIO Community Edition used for licence files is archived upstream. It is pinned and isolated for this demo; production should use a maintained private S3-compatible service.
- The Arabic text was reviewed by the team against a UAE terminology glossary (NA-09, HA-09), not by a professional translator.

## Resources

### References

- The official `ft_transcendence` subject, v21.2
- [FastAPI](https://fastapi.tiangolo.com/), [SQLAlchemy](https://docs.sqlalchemy.org/), [Alembic](https://alembic.sqlalchemy.org/), [Pydantic](https://docs.pydantic.dev/)
- [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Playwright](https://playwright.dev/)
- [Docker Compose](https://docs.docker.com/compose/), [Caddy](https://caddyserver.com/docs/), [Redis pub/sub](https://redis.io/docs/latest/develop/interact/pubsub/), [PostgreSQL 16](https://www.postgresql.org/docs/16/)
- [WCAG 2.1](https://www.w3.org/TR/WCAG21/), [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
- [NHTSA vPIC API](https://vpic.nhtsa.dot.gov/api/), ISO 3779 (VIN structure)

### How AI was used

Every member used an AI coding assistant. Each person reviewed, tested and can explain every change in their own area. The project also has an AI pull-request review workflow (`.github/workflows/claude-review.yml`) that comments on pull requests; humans decide what is merged.

| Member | Tasks and parts where AI assisted |
| --- | --- |
| Agegnew | Scaffolding the backend and models, the mileage-flag and import transaction logic and their concurrency tests, the PDF layout, search and import/export, merge-conflict resolution, the final code review of NA-03 to NA-07, the HA-08 accessibility pass, the Arabic review of Hassan's pages (HA-09), the UI redesign, the Makefile, and drafting the README and progress notes. |
| Naser | The session, CSRF and Argon2id auth code with the signup/login/profile pages (NA-01), the role dependencies, user CRUD API and role-based navigation (NA-02), the organisation registration and approve/reject/resubmit flow (NA-03), the member and staff-account endpoints and pages (NA-04), the partner key model, rate limiter and partner documentation (NA-05), the throttling, session rotation, row-locked last-admin checks and the cross-organisation test matrix (NA-06), first drafts of the Privacy Policy and Terms in both languages (NA-07), and checking the Arabic wording against the UI glossary (NA-09). I wrote the acceptance criteria and reviewed and tested each change. |
| Veronika | The Dockerfiles, Compose and Caddy configuration and startup instructions (VE-02), the document API, storage and upload/preview UI (VE-03), Redis and the WebSocket API with reconnect (VE-04), the notification API and inbox (VE-05), the deployment docs and ERD check (VE-06), the CI workflow, recovery scripts and smoke test (VE-08), and the offline decoder with vPIC integration (VE-09). |
| Hassan | Scaffolding the app shell, routes and typed API client (HA-01), the design-system components and the showcase page (HA-02), moving UI text into the English/Arabic catalogs and the right-to-left checks (HA-03), the watchlist, admin review and entity dashboard pages with their tests (HA-04 to HA-06), and the Playwright specs and CI job (HA-07). Hassan reviewed and tested each change. |
