# Sijil - Browser support (HA-07)

Module: **Minor - Support for additional browsers.** Chrome is mandatory. The team supports **Firefox** and **Microsoft Edge** as well. One Playwright suite, [`e2e/`](../e2e), runs unchanged in all three browsers and on a 375 px phone viewport. It covers the main flows of every role, including licence uploads, live WebSocket notices and the Arabic layout, against the full Compose stack in CI.

## Supported browsers

| Browser | Engine | Minimum | Tested with (local run 2026-12-08) |
| --- | --- | --- | --- |
| Google Chrome | Blink | Current and previous stable | Playwright Chromium 159.0.8154.6 (Chrome for Testing) |
| Mozilla Firefox | Gecko | Current stable and ESR | Playwright Firefox 159.0 |
| Microsoft Edge | Blink | Current and previous stable | Edge stable (`channel: 'msedge'`) in CI. See [Edge on managed Windows](#edge-on-managed-windows) |
| Phones (Chrome on Android) | Blink | | Playwright Chromium, Pixel 7 profile at 375 x 812 |

The UI uses only features that all three engines support: native `<dialog>` with `showModal()` and `::backdrop`, `dvh` units, CSS logical properties (for right-to-left layout), `<input type="date">`, `fetch`, `AbortController`, `URL.createObjectURL` and the WebSocket API. The Vite build targets Vite's default "baseline widely available" browsers. No vendor prefixes or user-agent checks are used. Safari is not a target of this module and is not tested.

## What the suite covers

All specs use role and label locators (`getByRole`, `getByLabel`). The visible English strings they match are kept in [`e2e/support/strings.ts`](../e2e/support/strings.ts), so a wording change (for example the HA-03 translation work) is updated in one place. An automatic fixture fails any test where the page logs a console error or throws an uncaught exception. A test may allow a specific expected message, such as the browser's own log line for a 401 after a wrong password.

| Spec | Features |
| --- | --- |
| `public.spec.ts` | Home page and VIN lookup (normalising case, spaces and dashes) to the timeline; invalid VIN message; mileage-warning, correction and corrected badges; empty VIN offers Watch; PDF report download (checks the `%PDF-` header); Privacy Policy and Terms in English and Arabic (RTL); 404 page |
| `auth.spec.ts` | Sign up, log out, log in; wrong password; protected page redirects to login and back; the guest Watch link returns to the vehicle; role guards for consumer, workshop staff and platform admin |
| `watchlist.spec.ts` | Watch from the timeline, alerts off (kept after reload), unwatch; add a VIN with no history |
| `workshop.spec.ts` | Add records through the form (native date input); a lower reading is flagged and shown on the public timeline; correct the flagged record; entity dashboard with staff activity; a pending organisation cannot add records |
| `records-search.spec.ts` | Admin record search: VIN and flag filters, column sort (`aria-sort`), page size and pager; CSV export download; CSV import (check, confirm dialog, records appear on the timeline); CSV template download |
| `organisation.spec.ts` | Register a business with a PNG licence (upload with progress), the pending organisation page, preview the file in a dialog, remove it while under review; a platform admin approves from another session and the applicant gets the notice live over the WebSocket; the notification centre marks it as read |
| `account-language.spec.ts` | Profile: change the name (kept after reload) and the password, focus on the invalid confirmation field, sign in with the new password. Language: switch to Arabic (`dir="rtl"`, the header mirrors, VIN input stays left-to-right), kept after reload, back to English; also on the phone viewport |
| `admin.spec.ts` | Organisations (filter, manage panel), users (search, manage panel), flags queue and corrections trail, audit log filters, issue and revoke a partner API key in modal dialogs |
| `a11y-responsive.spec.ts` | Skip link is the first Tab stop and moves focus to `<main>`; modal keeps focus inside, closes on Escape and the Close button and returns focus; no sideways scrolling at 375 px on 19 public, admin and workshop routes; the phone menu |

Tests tagged `@mobile` also run in the `mobile-chromium` project. Tests that change data use fresh random VINs and freshly signed-up accounts, so the suite can rerun on the same database.

## Results

Local run on 2026-12-08, Windows 11, against the **real backend** (FastAPI on PostgreSQL 16.6 with Alembic migrations and the demo seed, no Redis or MinIO) and the production frontend build served by `vite preview`:

| Project | Tests | Passed | Failed | Notes |
| --- | --- | --- | --- | --- |
| chromium | 35 | 35 | 0 | |
| mobile-chromium | 4 | 4 | 0 | `@mobile` tests only |
| firefox | 35 | 35 | 0 | |
| msedge | 35 | not run locally | | Blocked by Windows group policy on the test machine (see below). Runs in the CI `e2e` job. |

Problems the suite found, and their fixes:

| Problem | Browsers | Fix |
| --- | --- | --- |
| The entity dashboard scrolled sideways by 106 px at 375 px. The staff table's visually hidden "Records" header (`sr-only`, which is `position: absolute`) was positioned relative to the page, not to the table's scroll box, so it widened the document. | All (seen in Chromium and Firefox) | `Table` adds `relative` to its `overflow-x-auto` wrapper (`frontend/src/components/ui/Table.tsx`, unit test in `Table.test.tsx`) |
| The watchlist alerts checkbox only changes after the server confirms. Firefox reported the click as "did not change state" when the test used `uncheck()`. The app behaves correctly; the test now clicks and waits for the confirmed state. | Firefox (test timing only) | Test change only |

Backend unit and integration tests (`pytest`) ran against the same PostgreSQL: 653 passed, 1 skipped (the Redis fan-out test, which needs `TEST_REDIS_URL`).

## Known browser differences and limitations

- **Date fields** (service date, search date ranges) use the native `<input type="date">`. Chrome and Edge show their own calendar pop-up, and Firefox shows a different one. The display format follows the browser or OS locale (for example `12/08/2026` or `08/12/2026`), while the value sent to the API is always ISO `YYYY-MM-DD`. Dates shown by Sijil itself are always day first (`DD/MM/YYYY`). This is deliberate: native pickers are accessible and work on phones.
- **PDF report**: the "Download report (PDF)" link has the `download` attribute, so all three browsers save the file instead of opening it. Opening it afterwards uses the browser's own viewer (Chrome/Edge PDF viewer, Firefox PDF.js). The look and Arabic text rendering can differ slightly between viewers. The file is the same.
- **File downloads** (CSV/JSON export, CSV template): saved through a temporary object URL. Each browser applies its own download settings (ask where to save, the downloads panel). Playwright checks the file name and contents in every engine.
- **File input** (`Import records`): the "Choose file" button text and the "No file selected" text come from the browser and the OS language, not from Sijil.
- **Scrollbars**: Firefox and Chromium-based browsers draw scrollbars differently (wide tables scroll inside their own box). This does not affect layout because tables never widen the page (see the fix above).
- **Local HTTPS** (Docker Compose demo): Firefox can use its own certificate store instead of the operating system's. If Firefox warns about `https://localhost` after the Caddy root certificate was trusted in the OS, import it in Firefox too (Settings > Privacy & Security > Certificates > View Certificates > Authorities > Import). The e2e suite sets `ignoreHTTPSErrors`, so this does not affect the tests.

### Edge on managed Windows

Playwright drives Edge through the DevTools protocol. On the Windows machine used for the local run, group policy sets `RemoteDebuggingAllowed=0` and `HeadlessModeEnabled=0` (Edge 158.0.4370.61), so Edge refuses to start under automation: "DevTools remote debugging is disallowed by the system admin". The `msedge` project therefore runs in CI (GitHub's Ubuntu runner installs Edge stable with `npx playwright install msedge`). Edge uses the same Blink engine as Chrome, which passed every test locally. A manual check in Edge on that machine is still advised before the module is signed off.

## Run the suite locally

You need Node 24 and a running Sijil stack. Pick one.

**A. Docker Compose (HTTPS, closest to production)**

```bash
cp .env.example .env    # set POSTGRES_PASSWORD, MINIO_ROOT_PASSWORD, SEED_DEMO_PASSWORD
docker compose -f compose.yaml -f e2e/compose.e2e.yaml up --build -d
cd e2e
npm ci
npx playwright install chromium firefox     # add msedge if Edge is not installed
E2E_BASE_URL=https://localhost E2E_DEMO_PASSWORD='<SEED_DEMO_PASSWORD>' npx playwright test
```

`e2e/compose.e2e.yaml` only raises the per-IP sign-in and sign-up throttles, because every test signs in from the same address. Do not use it for a real deployment.

**B. Without Docker** (what the local run above used)

```bash
# backend/.env: DATABASE_URL to a PostgreSQL 16 database, SEED_DEMO_PASSWORD, COOKIE_SECURE=false
# (plain http), LOGIN_ATTEMPTS_PER_IP=10000 and SIGNUPS_PER_IP=10000
cd backend && uv sync --python 3.12 && uv run alembic upgrade head && uv run python -m app.seed
uv run uvicorn app.main:app --port 8000
# second terminal
cd frontend && npm ci && npm run build && npx vite preview --port 4173   # proxies /api to :8000
# third terminal
cd e2e && npm ci && npx playwright install chromium firefox
E2E_DEMO_PASSWORD='<SEED_DEMO_PASSWORD>' npx playwright test
```

`vite preview` reuses the `server.proxy` setting from `vite.config.ts`, so `/api` (including the WebSocket) reaches uvicorn without extra configuration. Without Redis the API uses its in-process relay. Without MinIO only licence document upload and preview are unavailable; no spec covers them.

Useful commands: `npm run test:chromium`, `npm run test:firefox`, `npm run test:edge`, `npx playwright test --project=mobile-chromium`, `npm run report` (opens the HTML report), `npm run typecheck`.

## CI

The `e2e` job in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every pull request. It writes a throwaway `.env`, starts the full Compose stack with the e2e override, waits for `https://localhost/health`, installs Chromium, Firefox and Edge with their system dependencies, and runs all four projects with one worker and one retry. On failure it uploads the HTML report, traces and screenshots as the `playwright-report` artifact (kept 14 days) and prints the `init`, `api` and `caddy` logs. The stack is removed with its volumes at the end.

## Not covered by the suite

- Licence upload and the live WebSocket notice need MinIO and Redis, so `organisation.spec.ts` runs against the Compose stack (CI, or `docker compose up` locally), not against `vite preview` with a bare uvicorn.
- Safari/WebKit: not part of the module.
