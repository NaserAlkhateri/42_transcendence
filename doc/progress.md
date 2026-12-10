# Sijil - Progress

Last updated: 2026-12-10 (release: NA-03 to NA-07 reviewed and closed, HA-08 finished, NA-08 module sign-off, final README, pre-submission cleanup).

Plan and ownership: [`TEAM.md`](TEAM.md). Board: https://trello.com/b/iRrhRK44

## Summary
- **Week 1 is done for Agegnew, Naser and Hassan.** AG-01, AG-02, NA-01, NA-02, HA-01 and HA-02 are merged on `main` and verified in Chromium against the real backend and seed data.
- **Veronika joined on 2026-11-19 and took over Burhan's cards.** They kept their numbers and were renamed from `BU-` to `VE-` (VE-01 to VE-06, VE-08, VE-09).
- **VE-01 to VE-05 are done and merged** (Veronika's PRs #20 to #24, merged to `main` together in PR #25 on 2026-11-27). They add the architecture and WebSocket contract, the single-command HTTPS start with Docker Compose and Caddy, private licence document uploads, WebSocket live updates over Redis and the notification centre. All File upload, Real-time and Notification checklist items are ticked; the modules still need a peer review and Naser's PO sign-off.
- **HA-04, HA-05 and HA-06 are done and merged** (Hassan's PRs #30 to #32, merged to `main` together on 2026-12-01). They add the consumer watchlist with per-VIN alerts, the platform-admin flagged-readings queue, corrections trail and audit log, and the entity dashboard with per-staff activity. None of them needs a migration. The modules still need a peer review and Naser's PO sign-off.
- **VE-08 is merged** (PR #27): CI runs the backend, frontend and deployment checks on every PR. On 2026-12-01 `npm audit` began failing on new react-router and cross-spawn advisories; the lockfile was bumped to fixed versions.
- **Week 2 is done for Agegnew:** AG-03 record submission, AG-04 corrections and AG-05 bilingual PDF report are merged and verified in Chromium against the real backend.
- **Week 3 is done for Agegnew:** AG-06 advanced search and AG-07 CSV/JSON import and export were built on the `agegnew` branch and go to `main` on 2026-11-19, tested and verified in Chromium against the real backend. All Advanced search items (filters, sorting, pagination) and all Data export/import items (multiple formats, import with validation, bulk operations) are ticked. AG-08 (PM) is done: the README contributions, module notes and this log are up to date. The modules still need a peer review and Naser's PO sign-off.
- **NA-03 organizations is merged** (registration, admin review, create/edit/delete). Licence documents are shown on the review screen since VE-03.
- **NA-07 Privacy Policy and Terms of Service are merged** (PR #18; the card is still in Review on Trello). Both pages have real Sijil-specific content in English and Arabic (with a language switch and right-to-left layout), are linked from the footer, and are linked where people agree to them (signup, business registration).
- **NA-06 security hardening is merged** (PR #17; the card is still in Review on Trello). It adds login, signup and password throttling, a new session after a password change, the last-platform-admin lock, platform-admin password resets, security headers, a 1 MB body limit and a cross-organization access test matrix. The full list, and what Caddy (VE-02), uploads (VE-03) and WebSockets (VE-04) must add, is in [`SECURITY.md`](SECURITY.md).
- **NA-05 partner API is merged**: six key-authenticated endpoints at `/api/partner/v1` (vehicle summary and history, watchlist GET/POST/PUT/DELETE), admin-issued and revocable keys, per-key rate limiting with 429, and partner docs (`doc/PARTNER_API.md`, `/api/partner/v1/docs`). All eight Public API checklist items are ticked; it still needs a peer review and Naser's PO sign-off.
- **NA-04 members and staff accounts is merged**: entity admins add and remove members, create staff accounts with a temporary password, and assign entity roles. With NA-03 + NA-04, all four Organization-system checklist items are ticked; the module still needs a peer review and Naser's PO sign-off.
- On `main` (with NA-03): backend 172 tests, frontend 119 tests, lint and build clean. With NA-04: backend 186, frontend 125. With NA-05: backend 209, frontend 130. With NA-06: backend 229, frontend 136. With NA-07: frontend 146. With AG-06 + AG-07: backend 518, frontend 261. With VE-01 to VE-05: backend 531, frontend 265. With HA-04 to HA-06: backend 654, frontend 315. With HA-03, HA-07, VE-06 and VE-09: backend 665, frontend 338.
- **HA-03 and HA-07 are done and merged** (Hassan's branches `HA-03-i18n-rtl` and `HA-07-e2e-browsers`, merged to `main` with VE-06 and VE-09 on 2026-12-10). HA-03 adds typed English/Arabic catalogs, a header language switcher and full right-to-left mirroring on every page ([`I18N.md`](I18N.md)). HA-07 adds a Playwright suite in `e2e/` for Chrome, Firefox and Edge that CI runs against the Compose stack ([`BROWSERS.md`](BROWSERS.md)). The Arabic text still needs a native-speaker check. The modules still need a peer review and Naser's PO sign-off.
- **VE-06 and VE-09 are done and merged** (Veronika's PR #29 and branch `feat/ve-09-vin-decoder`, merged on 2026-12-10). VE-06 updates the README instructions and adds the deployment guide ([`DEPLOYMENT.md`](DEPLOYMENT.md)) and database schema ([`DATABASE.md`](DATABASE.md)). VE-09 adds the offline VIN decoder with optional NHTSA vPIC enrichment on `/vehicles/:vin`. On merge with HA-03, its new timeline text moved into the i18n catalogs (English and Arabic).
- **Release review (2026-12-10, Agegnew):** NA-03 to NA-07 were peer-reviewed and closed. Fixes from the review: an approved organisation's name and type are locked for entity admins; the last entity admin is protected on every path (including disabling or deleting the account) with a row lock; business registrations are throttled; a duplicate member add answers 409; the 1 MB body limit also counts streamed bodies; platform admins can create users; the Privacy Policy describes what the audit log keeps; the unused `attachments` table is dropped (migration `0006`). Entity admins can remove their own licence files while the business is under review.
- **HA-08 finished (Hassan's card, completed by Agegnew):** UAE copy pass (home page for UAE car buyers with the VIN/Mulkiya guidance, UAE demo data in the showcase, sand surface tokens), contrast fixes for text and control borders, modal drag fix, reduced motion, focus moves to the first invalid field in every form, EmptyState heading levels, the menu's `aria-controls`, the textarea counter, a per-page error boundary, an automatic retry after `csrf_failed`, the Access-denied tab title, the full colour scales and icon list in `DESIGN_SYSTEM.md`, and the unused `components/TextField.tsx` removed.
- **NA-08 module sign-off: 17 points claimed** (5 majors + 7 minors; 14 required). Every claimed module was checked against the subject's bullets; see the [README modules table](../README.md#modules). The notification minor is not claimed: the inbox does not cover every create, update and delete action.
- **Final review before submission:** NA-09 (Naser, PR #37) and HA-09 (Hassan's card, done by Agegnew). The README AI-use rows and contributions are final, and the Arabic text was reviewed against the glossary and checked page by page in the browser.

## Card status

| Card | Owner | Status | Notes |
| --- | --- | --- | --- |
| AG-01 Backend bootstrap, schema, migrations, seed | Agegnew | Done | |
| AG-02 VIN lookup and timeline | Agegnew | Done | API + `/vehicles/:vin` page. The Watch button works for signed-in users since HA-04. |
| NA-01 Signup, login, logout, profile | Naser | Done | Follow-ups for NA-06 are on the Trello card |
| NA-02 Users, roles, role-based views | Naser | Done | Turning a consumer into entity staff needs memberships (NA-04) |
| HA-01 Frontend bootstrap and app shell | Hassan | Done | |
| HA-02 Custom design system | Hassan | Done | Follow-ups for HA-08 are on the Trello card |
| HA-03 English/Arabic and RTL | Hassan | Done | Typed EN/AR catalogs, header switcher (`?lang=`, saved in `localStorage`), full mirroring with logical utilities, Western digits, legal pages follow the app language. See [`I18N.md`](I18N.md). Arabic needs a native-speaker check. |
| HA-04 Watchlist | Hassan | Done | PR #30. `/api/v1/me/watchlist` (watch any valid VIN, alerts on/off, unwatch); Watch button on `/vehicles/:vin` and the `/watchlist` page. Alerts reuse the VE-05 pipeline. |
| HA-05 Admin review queue and audit log | Hassan | Done | PR #31. Read-only, platform admins: `/admin/flags` (mileage-flagged readings, corrections as the dispute trail) and `/admin/audit` (filterable audit log, credential-like keys redacted). |
| HA-07 Playwright e2e and Chrome/Firefox/Edge testing | Hassan | Done | `e2e/` Playwright suite (35 tests, role/label locators, console-error guard) in Chromium, Firefox, Edge and a 375 px phone project; CI `e2e` job on the Compose stack. Local run against the real backend: Chromium 35/35, phone 4/4, Firefox 35/35; Edge blocked by group policy on the test PC, runs in CI. Fixed a 106 px sideways scroll at 375 px (dashboard table). Results and limitations: [`BROWSERS.md`](BROWSERS.md). |
| HA-06 Entity dashboard | Hassan | Done | PR #32. `/organizations/:id/dashboard` (`/dashboard` opens the first approved organisation): totals, your own submissions, per-staff activity for entity admins, records list filtered by `staff_id`. |
| VE-01 Architecture and contracts | Veronika | Done | Was BU-01 (Burhan). Repository/API decisions in `doc/ARCHITECTURE.md`; WebSocket v1 in `contracts/websocket.asyncapi.json`; contract tests in `backend/tests/test_contracts.py` |
| VE-02 Docker Compose, Caddy, HTTPS | Veronika | Done | `docker compose up --build -d` runs migrations, seed and the HTTPS stack. See the [README](../README.md#instructions). |
| VE-03 Private licence documents | Veronika | Done | Registration and organisation uploads, private MinIO, platform-admin preview and audited removal. Builds on VE-02. |
| VE-04 WebSocket live updates | Veronika | Done | Authenticated WSS, Redis fan-out, live timeline and watch alerts, refetch on reconnect. Builds on VE-02. |
| VE-05 Notification centre | Veronika | Done | Private inbox, unread badge and read state across sessions; watch alerts, organisation, membership and administrative account events. Builds on VE-04. |
| VE-08 CI, smoke test, backups | Veronika | Done | PR #27. `.github/workflows/ci.yml` (backend, frontend, deployment jobs), deployment smoke test, backup/restore. |
| VE-06 Deployment docs and integration support | Veronika | Done | PR #29. README instructions, [`DEPLOYMENT.md`](DEPLOYMENT.md) (hosted HTTPS, troubleshooting, integration checklist), [`DATABASE.md`](DATABASE.md) (ERD and key field types). |
| VE-09 VIN decoder | Veronika | Done | Offline manufacturer and model-year estimate, optional NHTSA vPIC enrichment (`GET /api/v1/vehicles/{vin}/decode`, cached 24 h in memory, `VPIC_ENABLED`). Shown on `/vehicles/:vin`. |
| AG-03 Service record submission + mileage flags | Agegnew | Done | `/workshop/records/new`; `record.added` is published for VE-04 |
| AG-04 Corrections linked to originals | Agegnew | Done | `/workshop/corrections`; a record is corrected once (chain to fix a fix) |
| AG-05 Consumer-safe PDF report | Agegnew | Done | English + Arabic; download button on `/vehicles/:vin` |
| AG-06 Advanced search | Agegnew | Done | `/workshop/records` (own organisation), `/admin/records` (all). API in `backend/README.md` |
| AG-07 CSV/JSON import and export | Agegnew | Done | Export on both search pages; import at `/workshop/records/import`. Privacy Policy updated for downloads |
| AG-08 PM: coordination, demos, README | Agegnew | Done | README contributions and module notes, this progress log |
| NA-03 Organizations: registration, approval, CRUD | Naser | Done | `/organizations/register`, `/organizations/:id`, `/admin/organizations`. Licence documents are on the review screen since VE-03. |
| NA-04 Organization members and staff accounts | Naser | Done | Members panel on `/organizations/:id` (entity admins) and in the admin Manage panel |
| NA-05 Partner API (keys, rate limit, docs) | Naser | Done | `/admin/api-keys` page; guide in `doc/PARTNER_API.md` |
| NA-06 Security hardening and review | Naser | Done | `doc/SECURITY.md`; admin "Reset password" on `/admin/users` |
| NA-07 Privacy Policy and Terms of Service | Naser | Done | `/privacy`, `/terms` (`?lang=ar` for Arabic); text in `frontend/src/pages/legal/` |
| HA-08 Responsive, accessible UI and UAE pass | Hassan (finished by Agegnew) | Done | UAE copy and demo data, contrast, focus on the first invalid field, error boundary per page, CSRF retry; see the summary above |
| NA-08 PO: acceptance and module sign-off | Naser (done by Agegnew) | Done | 17 points signed off against the subject; README modules table |
| NA-09 Final review: README, AI use, Arabic text | Naser | Done | PR #37: Arabic fixes for his catalogs and the legal pages, his AI-use row |
| HA-09 Final review: README, AI use, Arabic text | Hassan (done by Agegnew) | Done | Arabic review of the remaining catalogs, Arabic click-through on desktop and phone, his AI-use row |

Week-1 review fixes merged on 2026-10-13:
- `GET /api/v1/auth/session` answers 200 with `user: null` for guests, so loading the app no longer prints a 401 in the console.
- Logout lands on `/` and only clears the user once the server confirms. A failed logout says so and keeps you signed in.
- An admin edit that changes the email to a taken one and disables the user in the same request answers 409 (it used to answer 500). `page` on the user list is capped, so a huge value answers 422 instead of 500.
- The admin user list shows its load error instead of a loading row that never ends. A favicon was added, so a clean load logs no 404.

## What you can build on

### Auth (NA-01)
- Session cookie `sijil_session` (HttpOnly, Secure, SameSite=Lax). Only a hash of the token is stored in `sessions`.
- **CSRF:** every POST/PUT/PATCH/DELETE under `/api/v1` must send the header `X-CSRF-Token` with the value of the `sijil_csrf` cookie. Get the cookie from `GET /api/v1/auth/csrf`. Without it the API answers 403 `csrf_failed`. The partner API (NA-05) will use its own router without this check.
- Endpoints: `/api/v1/auth/{csrf,session,signup,login,logout}`, `GET/PATCH /api/v1/me`, `POST /api/v1/me/password`. `GET /auth/session` is the SPA's start-up probe (200 with `user` or `null`); `/me` still answers 401 when signed out.
- Passwords: 10 to 128 characters, Argon2id.

### Permissions (NA-02)
Use these in every new protected route (`backend/app/auth/`):

| Guard | Use it for |
| --- | --- |
| `CurrentUser` | Any signed-in user. Also blocks accounts that still have a temporary password. |
| `PlatformAdmin` | Platform admin only. |
| `require_org_role(db, user, org_id, {MemberRole...})` | Actions inside one organization. The user needs an **active** membership of *that* organization with one of the roles. Platform admins pass. |

Example (submitting a service record, AG-03):

```python
@router.post("/organizations/{org_id}/records")
def submit(org_id: uuid.UUID, body: RecordIn, user: CurrentUser, db: DbSession):
    require_org_role(db, user, org_id, {MemberRole.ENTITY_ADMIN, MemberRole.ENTITY_STAFF})
    ...
```

The approved-organization check is still up to the route. The guard checks membership and role, not organization status.

- `GET /api/v1/me` returns `effective_role` (`platform_admin` > `entity_admin` > `entity_staff` > `consumer`) and `memberships` (organization, role, status). The frontend uses `effective_role` for navigation and route guards.
- Admin user API: `/api/v1/admin/users` (list, search, filter, paginate, view, edit, delete, change membership role). Every edit and delete writes to `audit_events` through `app/services/audit.py:record_audit`. Please use the same helper for your own audit events.

### Frontend (`frontend/`)
- `src/lib/api.ts`: fetch wrapper that sends cookies, adds the CSRF header and turns error responses into `ApiError`.
- `src/auth/`: `useAuth()` gives the current user and `login`/`signup`/`logout`. The start-up probe is `GET /api/v1/auth/session`.
- `src/lib/roles.ts`: `hasRole()` and `navItemsFor()`. Add your nav links there, per role.
- `src/routes/guards.tsx`: `RequireAuth`, `RequireGuest` and `RequireRole`.
- `src/components/ui`: the design system (see `doc/DESIGN_SYSTEM.md` and `/design-system`). Build every page from it.
- `src/lib/vin.ts` (`parseVin`) and `src/lib/timeline.ts`: VIN normalization and timeline types. `/vehicles/:vin` is the consumer timeline page.

## Running and testing locally

```bash
cd backend && uv sync && uv run pytest        # needs Docker running, or TEST_DATABASE_URL
cd frontend && npm install && npm run lint && npm test && npm run build
```

Dev setup: run the backend on port 8000 (see `backend/README.md`) and `npm run dev` in `frontend/`. Vite proxies `/api` to the backend. Demo accounts come from `python -m app.seed` and are listed in `backend/README.md`.

Current results (2026-12-10): backend 674 tests; the frontend Vitest suite with typecheck and lint; and the Playwright suite, 38 tests per desktop browser (Chromium, Firefox, Edge) plus 5 on a 375 px phone. CI runs all of them on every pull request.

## Notes for teammates
- **Everyone (week 2):** `POST /api/v1/organizations/{id}/records` is how history is written. Listen for new records with `app.services.events.subscribe` (`record.added`: VIN, record id, date, flag, corrected id). Veronika's WebSocket (VE-04), Hassan's watchlist alerts (HA-04) and the admin flagged queue (HA-05) can all build on it. Work-code labels (English + Arabic) come from `GET /api/v1/work-codes`.
- **Hassan (HA-04):** the Watch button lives in `src/components/WatchVinButton.tsx`. Guests are sent to log in and come back to the VIN. Wire the signed-in state to the watchlist API there.
- **Veronika (VE-02):** the session and CSRF cookies are `Secure`, so the stack has to be served over HTTPS through Caddy. Caddy should route `/api/*` to FastAPI and everything else to the frontend build. `COOKIE_SECURE` and `SESSION_TTL_HOURS` are in `backend/.env.example`.
- **Agegnew (AG-03 onward):** use `require_org_role` for record submission. Deleting a user leaves their service records in place, with `staff_id` set to NULL and the stored `staff_name` kept.
- **Veronika (VE-05):** `organization.reviewed` is published on approve and reject (`organization_id`, `name`, `status`, `rejection_reason`).
- **Hassan (HA-04):** the partner watchlist (`partner_watchlists`) is separate from the consumer one (`watchlists`). Watching a VIN with no history creates its `vehicles` row; the timeline still answers `vehicle: null` until the first record exists (`services/timeline.py:has_history`), so the page keeps offering Watch and hides the PDF button. Use the same helper if the consumer watch creates vehicles too.
- **Everyone: keep the legal pages true.** The Privacy Policy already describes licence documents (VE-03), in-app notifications (VE-05) and VIN decoding through NHTSA vPIC (VE-09), as designed in ARCHITECTURE.md. If your card stores, shows or shares data differently, or adds browser storage (e.g. a language preference in HA-03), update `frontend/src/pages/legal/privacy.ts` / `terms.ts` and `LEGAL_UPDATED` in the same PR. Hassan: the Arabic text needs a native-speaker check in HA-03, and the pages' own language switch can hand over to the app-wide one.
- **Entity roles need an approved organization:** since NA-03, `effective_role` only counts memberships of approved organizations. A pending registrant is `consumer` in the UI, but `require_org_role` still lets them manage their own registration.
- **Hassan (HA-05):** the admin flagged-records queue can reuse AG-06: `GET /api/v1/admin/records?flagged=true` (all filters, sorting and paging) and the `/admin/records` page.
- **Hassan (HA-03):** merged: every page, including `RecordSearchPage.tsx` and `workshop/ImportRecordsPage.tsx`, reads its text from `frontend/src/i18n`. **Everyone:** new UI text goes into the catalogs (`frontend/src/i18n/messages/`, English and Arabic side by side) and layout uses logical utilities (`ms-`, `pe-`, `start-`, `text-end`); the tests fail otherwise. How-to in [`I18N.md`](I18N.md).
- **Hassan (design system):** AG-06 added an optional `sort` prop to `Table` columns (sets `aria-sort`); it could go in `DESIGN_SYSTEM.md`. `Pagination` prints its total without a thousands separator ("1320 results"). With the extra nav entries, the desktop header wraps onto two lines between 640 and 760 px; moving AppLayout's desktop nav from `sm:` to `md:` fixes it.
- **Everyone:** `src/lib/api.ts` can now send a file as the raw request body (`rawBody`), and `apiResponse()` returns the Response for downloads. `src/lib/download.ts` saves a response as a file. Use them for any new upload or download.
- **Seed and test emails:** the email validator rejects reserved domains such as `.test` and `.local`. The seed's `@sijil.demo` addresses are fine. In tests, use `@example.ae`.

## Open items
- A wrong-password login still shows the API's 401 in the console. That is the failure path, not a page load.
- Entity admins can't reset a member's password (by design). Platform admins can, from `/admin/users` (NA-06).
- Records from one import share one `created_at` (the database's `now()` is per transaction), so "newest first" orders a batch by record id, not file order.
- `tests/test_partner_api.py::test_watch_lifecycle_get_post_put_delete` fails on some runs (seen on 2026-10-19 on `main`, then passed). Naser to check whether it is time-dependent.
