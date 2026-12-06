# TestLedger

[![CI](https://github.com/abhi9910348188-tech/testledger/actions/workflows/ci.yml/badge.svg)](https://github.com/abhi9910348188-tech/testledger/actions/workflows/ci.yml)

A test case management system for QA teams: write test cases, group them into suites, run them, log defects when something fails, and see how a release is doing from one dashboard.

Built with **React 18 · Node.js / Express · PostgreSQL · Redis · Recharts**.

![Dashboard](docs/screenshots/dashboard.png)

| | |
|---|---|
| **Live demo** | _https://testledger.onrender.com_ (free tier: the first request after idle takes ~40 s to wake up) |
| **Deploy your own** | [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/abhi9910348188-tech/testledger): app, Postgres and Redis on Render's free tier, nothing to configure ([details](docs/DEPLOYMENT.md)) |
| **API docs (Swagger)** | `/api/docs` on the same host · raw spec at `/api/docs/openapi.json` |
| **Health check** | `/api/health` |

### Demo credentials

| Role | Email | Password | What to try |
|---|---|---|---|
| **Admin** | `admin@testledger.dev` | `Admin@123` | Users page, all projects, cache benchmark |
| **Test Lead** | `lead@testledger.dev` | `Lead@1234` | Create/edit cases, run a suite, suite report |
| **Tester** | `tester@testledger.dev` | `Tester@123` | *My work* → execute the pending tests in "Release 2.4.0 - Smoke" |
| **Read-only** | `viewer@testledger.dev` | `Viewer@123` | Everything is visible, nothing is editable |

The login page has one-click buttons for each role.

---

## Contents

- [Features](#features)
- [Requirement checklist](#requirement-checklist)
- [Architecture](#architecture)
- [Running it locally](#running-it-locally)
- [Project structure](#project-structure)
- [Caching and performance](#caching-and-performance)
- [Security](#security)
- [Testing](#testing)
- [Design decisions and trade-offs](#design-decisions-and-trade-offs)
- More docs: [Database schema](docs/DATABASE.md) · [User guide by role](docs/USER_GUIDE.md) · [Deployment](docs/DEPLOYMENT.md) · [API (OpenAPI)](backend/src/docs/openapi.yaml)

---

## Features

**Test cases**: title, description, priority, type, status, pre/post-conditions, ordered steps (action + expected result) and tags. Full-text search, filters (priority, type, status, tag, assignee, last result), sorting and server-side pagination. Bulk actions: set priority/status, assign, add to a suite, delete. Every edit stores a snapshot, so a case has a full **version history**. Each case has its own comment thread.

**Suites**: group cases into suites, reorder and remove them, then **run the whole suite** in one click. Each suite has a report with the latest result per case, its run history and linked defects.

**Test runs and execution**: a run creates a pending execution for each case, which can be assigned to a tester. Testers mark each step and the overall result (Passed / Failed / Blocked / Skipped) and add comments, environment, duration and **attachments** (screenshots, logs). A failed result offers to **log a defect** prefilled from the case. A run completes itself once nothing is pending. Each case keeps its full execution history.

**Dashboard**: KPIs, a status donut (pie), a 30-day execution trend (line), results by priority (stacked bar), coverage, tester workload, defect density and recent runs. Every chart can be switched to a data table.

**Also**: projects with members, an activity/audit log, a performance page with live cache metrics and a benchmark, CSV import/export, email notifications on assignment, dark mode, and user management for admins.

| | |
|---|---|
| ![Test cases](docs/screenshots/test-cases.png) | ![Run workspace](docs/screenshots/run-workspace.png) |
| Test case list (virtualised) with bulk actions | Run workspace: progress and per-tester filters |
| ![Execute dialog](docs/screenshots/execute-dialog.png) | ![Suite report](docs/screenshots/suite-report.png) |
| Executing a test step by step | Suite report (dark mode) |
| ![Test case detail](docs/screenshots/test-case-detail.png) | ![Performance](docs/screenshots/performance.png) |
| Case detail: steps, history, versions, comments | Cache metrics and benchmark |

---

## Requirement checklist

Each item from the brief and where to find it.

<details open>
<summary><strong>Core</strong></summary>

| Requirement | Where |
|---|---|
| JWT auth, 4 roles (admin, test-lead, tester, read-only) | `backend/src/services/auth.service.js`, `config/permissions.js` |
| Protected routes + role checks | API: `middleware/auth.js` (`authorize`). UI: `components/ProtectedRoute.jsx`, `components/Can.jsx` |
| Project CRUD + members | `services/project.service.js`, `pages/ProjectsPage.jsx`, `ProjectDetailPage.jsx` |
| Test case CRUD with all fields | `services/testCase.service.js`, `pages/TestCaseEditorPage.jsx` |
| Search, filter, bulk operations | `GET /api/testcases` (full-text + filters), `POST /api/testcases/bulk`, `components/testcases/BulkActions.jsx` |
| Execute: Pass/Fail/Blocked/Skipped, comments, attachments | `services/execution.service.js`, `components/executions/ExecuteDialog.jsx` |
| Defects from failed tests | `components/executions/DefectDialog.jsx`, `services/defect.service.js` |
| Execution history + audit trail | `components/executions/ExecutionHistory.jsx`, `audit_logs` table, Activity page |
| Assign tests to testers, track progress | `PATCH /api/testcases/:id/assign`, run workspace, *My work* page |
| Dashboard: summary, coverage, trends, priority, tester progress, defect density | `services/analytics.service.js`, `pages/DashboardPage.jsx` |
| At least 3 chart types | Pie (donut), line, bar (stacked + horizontal) in `components/charts/` |
| Suites: create, organise, run, report | `services/suite.service.js`, `pages/SuiteDetailPage.jsx` |

</details>

<details open>
<summary><strong>React</strong></summary>

| Requirement | Where |
|---|---|
| `useContext`: auth, theme, current project, permissions | `context/AuthContext.jsx` (user + `can()`), `ThemeContext.jsx`, `ProjectContext.jsx` |
| `useCallback` in forms and execution | `TestCaseEditorPage.jsx` (memoised `StepRow` + stable handlers), `ExecuteDialog.jsx`, `RunDetailPage.jsx` |
| `useMemo` for stats and filtered lists | `DashboardPage.jsx` (derived KPIs), `RunDetailPage.jsx` (filtered executions + progress), `TestCasesPage.jsx` |
| `React.lazy` + `Suspense` | Every page in `App.jsx`; `ExecutionHistory` and `ImportDialog` are lazy inside their pages |
| Virtual scrolling | `components/testcases/TestCaseList.jsx` (react-window); try *Performance Sandbox*, which has 2,000 cases |
| Pagination | Server side on every list endpoint (`utils/pagination.js`) |

</details>

<details open>
<summary><strong>Backend, caching, rate limits, security</strong></summary>

| Requirement | Where |
|---|---|
| All endpoints in the brief (`/api/auth/*`, `/api/projects`, `/api/testcases`, `/api/testexecutions`, `/api/analytics/dashboard`, `/api/suites`) | `backend/src/routes/` |
| Redis: analytics 15 min, suites 30 min, project metadata 1 h | `config/env.js` → `cacheTtl`, `utils/cache.js` |
| Cache invalidation | `invalidateProjectData()` is called by every write that affects cached data |
| Rate limits: auth 5/15 min, test cases 100/h, executions 200/h, analytics 50/h | `middleware/rateLimiters.js` (stored in Redis) |
| Validation + sanitisation, SQL injection, XSS | zod schemas in `validators/`, `utils/sanitize.js`, parameterised SQL throughout |
| Secure file uploads | `middleware/upload.js`: type whitelist, magic-byte check, random names, size limits |
| Schema with FKs + indexes | `backend/src/db/migrations/001_initial_schema.sql`, see [docs/DATABASE.md](docs/DATABASE.md) |
| Caching performance metrics | `GET /api/metrics/cache`, `POST /api/metrics/cache/benchmark`, Performance page |

</details>

<details open>
<summary><strong>Bonus</strong></summary>

| Bonus item | Status |
|---|---|
| CSV import / export | ✅ `GET /api/testcases/export`, `POST /api/testcases/import` (valid rows are imported, invalid rows come back with row numbers and reasons) |
| Email notifications | ✅ On assignment (nodemailer; logs to the console when SMTP isn't configured) |
| Test case versioning | ✅ Snapshot per edit, viewable in the *Versions* tab |
| CI/CD | ✅ GitHub Actions (tests against real Postgres + Redis, build, `npm audit`), Render auto-deploy |
| Comments / collaboration | ✅ Per test case |
| Dark mode | ✅ Follows the OS setting by default, with no flash on load |
| Test scheduling | ➖ Not built; runs are started manually (see trade-offs) |

</details>

---

## Architecture

```
 Browser (React SPA)
   │  access token in memory · refresh token in an httpOnly cookie
   ▼
 Express API  ──────────────────────────────────────────────────────────
   helmet · cors · compression · rate limiter (Redis store)
   → authenticate (JWT) → authorize(permission) → validate (zod + sanitise)
   → controller → service ──┬──► PostgreSQL  (source of truth)
                            └──► Redis       (cache-aside + rate-limit counters)
```

- **One deployable.** In production Express also serves the built React app, so the frontend and API share an origin: no CORS and a `SameSite=Strict` refresh cookie.
- **Layers.** Routes only wire middleware, controllers translate HTTP, and services hold the business logic and SQL. Services don't know about `req`/`res`, which keeps them easy to test.
- **Plain SQL, no ORM.** The interesting queries (latest result per case, 30-day trends, coverage) are easier to write and tune as SQL. Every query is parameterised.
- **Redis is optional at runtime.** If Redis is down the API falls back to an in-memory cache and rate-limit store and keeps serving. `/api/health` reports `cache: "memory-fallback"` when that happens.

---

## Running it locally

**Prerequisites:** Node 20+, PostgreSQL 14+, Redis 6+ (optional but recommended).

```bash
# macOS (Homebrew)
brew install postgresql@16 redis
brew services start postgresql@16
brew services start redis
createdb testledger
```

```bash
git clone https://github.com/abhi9910348188-tech/testledger.git
cd testledger

npm run install:all                      # installs backend + frontend
cp backend/.env.example backend/.env     # defaults work for a local setup

npm run db:migrate                       # creates the schema
npm run db:seed                          # demo users, 3 projects, 30 days of history

npm run dev:api                          # API      → http://localhost:4000
npm run dev:web                          # frontend → http://localhost:5173  (second terminal)
```

Open http://localhost:5173 and use one of the demo logins above. Swagger is at http://localhost:4000/api/docs.

| Script (from the repo root) | What it does |
|---|---|
| `npm run install:all` | Installs backend and frontend dependencies |
| `npm run dev:api` / `npm run dev:web` | API with auto-reload / Vite dev server (proxies `/api` to :4000) |
| `npm run db:migrate` | Applies `backend/src/db/migrations/*.sql` (tracked in `schema_migrations`) |
| `npm run db:seed` | Seeds demo data (skips if users already exist; `--force` to reseed) |
| `npm run db:reset` | Drops everything, migrates and reseeds |
| `npm test` | Backend test suite (needs Postgres; uses the `testledger_test` database) |
| `npm run build` then `npm start` | Production mode: Express serves `frontend/dist` on :4000 |

All environment variables are documented in [`backend/.env.example`](backend/.env.example).

### What the seed creates

- **ShopEase E-Commerce Platform**: 40+ cases across checkout, auth, search, cart and payments; 5 suites; 30 days of execution history; a completed regression run and an **in-progress "Release 2.4.0 - Smoke" run** with pending tests assigned to the tester login.
- **PayFlow Mobile Banking API**: a smaller project. The lead login is *not* a member, which shows project scoping.
- **Performance Sandbox**: 2,000 generated cases, for trying virtual scrolling and pagination.
- 7 users, defects in every status, comments and a version history.

---

## Project structure

```
├── backend/
│   ├── src/
│   │   ├── config/         env, Postgres pool, Redis client, permission matrix
│   │   ├── db/             migrations/*.sql, migrate.js, seed.js
│   │   ├── middleware/     auth, validate, rate limiters, upload, error handler
│   │   ├── routes/         URL → middleware chain → controller
│   │   ├── controllers/    HTTP in/out only
│   │   ├── services/       business logic + SQL
│   │   ├── validators/     zod schemas
│   │   ├── utils/          cache, sanitise, pagination, audit, mailer, errors
│   │   ├── docs/           openapi.yaml + Swagger UI mount
│   │   ├── app.js          express app (exported for tests)
│   │   └── server.js       boot + graceful shutdown
│   └── tests/              node:test + supertest
├── frontend/
│   └── src/
│       ├── api/            axios client (silent token refresh) + endpoint helpers
│       ├── context/        AuthContext, ThemeContext, ProjectContext
│       ├── hooks/          useApi, useDebounce
│       ├── components/     ui/, layout/, charts/, testcases/, executions/
│       ├── pages/          one lazily loaded chunk per route
│       └── styles/         design tokens + light/dark themes (plain CSS)
├── docs/                   DATABASE.md, USER_GUIDE.md, DEPLOYMENT.md, screenshots
├── .github/workflows/      CI
└── render.yaml             one-click Render blueprint (web + Postgres + Key Value)
```

---

## Caching and performance

**Cache-aside with namespaced keys.** `remember(key, ttl, loader)` returns the cached value if there is one; otherwise it runs the loader and stores the result. Every cached response carries an `X-Cache: HIT|MISS` header.

| Data | Key pattern | TTL | Invalidated when |
|---|---|---|---|
| Dashboard analytics + suite reports | `tl:analytics:project:{id}:dashboard:{days}`, `…:suite:{suiteId}` | 15 min | any case, execution, run, suite or defect write in the project |
| Suite lists | `tl:suites:project:{id}:list` | 30 min | suite or suite-membership changes |
| Project metadata | `tl:projects:item:{id}:meta`, `tl:projects:list:user:{id}` | 1 h | project or member changes |

Invalidation deletes by prefix with `SCAN` rather than `KEYS`, so it never blocks Redis.

**Measured** (Performance page → *Run cache benchmark*; local machine with Postgres 16 and Redis 7):

| Project | Build dashboard from Postgres | Read from Redis | Speed-up |
|---|---|---|---|
| ShopEase (43 cases, 30 days of history) | 9.3 ms | 0.14 ms | **66×** |
| Performance Sandbox (2,000 cases) | 13.5 ms | 0.15 ms | **90×** |

A cached `GET /api/analytics/dashboard` returns end to end in about 2 ms. The absolute numbers are small because the dataset is small. The gap grows with data size, which is why the 2,000-case project shows a bigger ratio.

**Other performance work**
- The dashboard is **one request**, run as parallel queries inside the cached loader, instead of 7 separate calls from the browser.
- "Latest result per case" uses a `LATERAL` join on `(test_case_id, executed_at DESC)` instead of a window function over the whole table.
- A GIN index on the generated `tsvector` column handles search, and a GIN index on `tags` handles tag filters.
- Bulk inserts use `unnest()`, so running a 500-case suite is one statement.
- Frontend: route-level code splitting, a vendor chunk for React and a separate chunk for charts, a virtualised list, debounced search, memoised rows, and gzip responses.

![Performance page](docs/screenshots/performance.png)

---

## Security

| Concern | How it's handled |
|---|---|
| Token theft | The access token (15 min) lives only in memory. The refresh token is an `httpOnly`, `SameSite=Strict`, `Secure` (in prod) cookie scoped to `/api/auth`, and only its SHA-256 hash is stored. |
| Stolen refresh token | **Rotation with reuse detection**: each refresh issues a new token, and presenting an already-used one revokes every session for that user. |
| Privilege escalation | `role` is never read from the register payload. Role changes are admin-only and revoke existing refresh tokens. Non-admins get a **404** for projects they aren't a member of, so IDs can't be probed. |
| Brute force | 5 failed logins per 15 min per IP, counted in Redis so it holds across instances. bcrypt (cost 10), and a dummy hash comparison for unknown emails so response timing doesn't reveal which emails exist. |
| SQL injection | Every query is parameterised. Sort columns come from an allow-list and are never interpolated from input. |
| XSS | Input is stripped of tags on the way in, React escapes on the way out, and a strict CSP (`script-src 'self'`) comes from helmet. |
| Prototype pollution / mass assignment | `__proto__`, `constructor` and `prototype` keys are dropped. zod schemas whitelist fields and replace `req.body` with the parsed result. |
| File uploads | Extension and MIME whitelist, a **magic-byte check** (a renamed `.exe` is rejected), random stored names, 5 MB / 5 files, downloads served as `attachment` with `nosniff`, plus a path-traversal guard. |
| CSV injection | Exported cells starting with `= + - @` are prefixed so spreadsheets don't run them as formulas. |
| Error leakage | Postgres errors are mapped to clean 400/409s, and stack traces never reach the client in production. |

`npm audit` reports **0 vulnerabilities** in both packages, and CI checks it on every push.

---

## Testing

```bash
createdb testledger_test   # once
npm test
```

21 tests (`node:test` + `supertest`) against a real Postgres database:

- **Auth**: register ignores `role`, generic 401s, refresh rotation, and reuse revoking the session
- **RBAC**: admin-only users API, project creation by role, a lead not seeing a project they're not in, case writes limited to leads, read-only users unable to execute, every role able to view the dashboard
- **Validation and security**: field-level enum errors, HTML stripped from stored text, SQL injection in search treated as text
- **Features**: version snapshot on edit, filters + pagination, bulk update, suite run → pending executions → auto-complete
- **Caching**: dashboard `MISS` → `HIT` → invalidated (`MISS`) after a new execution

CI (`.github/workflows/ci.yml`) runs the same suite against Postgres 16 and Redis 7 service containers, builds the frontend, and runs `npm audit`.

---

## Design decisions and trade-offs

- **Access token in memory, not localStorage.** XSS can't read it from storage. The cost is that a page reload needs a `/refresh` call, which happens silently before the first render.
- **The role lives in the JWT.** It saves a DB lookup on every request. A role change takes effect when the 15-minute access token expires (refresh tokens are revoked immediately). If instant revocation were needed I'd add a token-version check against Redis.
- **The auth limiter counts failed attempts only.** Five *total* logins per 15 minutes would lock out a QA team that shares an office IP. Set `RL_AUTH_COUNT_SUCCESS=true` for the strict reading of the brief.
- **Runs instead of free-floating executions.** Real QA work is "run this suite against build X", and a run gives progress, ownership and a natural place for a report. Ad-hoc executions (no run) are still supported from the case page.
- **Uploads go to local disk.** That's fine for a single instance. On Render's free tier the disk is ephemeral, so attachments disappear on redeploy. The upload middleware is the only place that would change to move to S3.
- **No ORM, no Redux.** The SQL is readable and fast, and three contexts plus a small `useApi` hook cover the client state without extra libraries.
- **Two browser tabs refreshing at the same moment** can trip the reuse detection and log the user out. A short grace window for the previous token would fix it. Left as-is, deliberately on the safe side.

### What I'd add next

Scheduled runs (a cron table and a worker), WebSocket push so the run workspace updates live, S3 uploads, a requirement → test case traceability matrix, and Playwright end-to-end tests.
