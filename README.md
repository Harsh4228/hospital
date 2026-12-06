# Hospital

Hospital is the management system for a small to mid-size hospital: patient registration, appointments, OPD, IPD, wards and beds, pharmacy, lab, billing, inventory and reports, behind one staff login with role-based access and a full audit trail.

It is built in phases. Each phase ends with something staff can use. See [Build status](#build-status).

## How it is built

| Part | Technology |
| --- | --- |
| Web app (`frontend/`) | Next.js 16 (App Router), React 19, Tailwind CSS 4 (Sass only for animated components), Framer Motion and GSAP, TanStack Query, React Hook Form + Zod |
| API (`backend/`) | Express 5 on Node 24 (TypeScript runs natively, no build step), Zod validation |
| Database | PostgreSQL, through Prisma 7 with versioned migrations |
| Auth | JWT access token + rotating refresh token, in httpOnly cookies for the web app |
| Contract | `backend/openapi.yaml`, browsable at http://localhost:4100/api/docs |

The two apps share no code. They agree only on the HTTP API in `openapi.yaml`, and each validates its own data. Read [docs/architecture.md](docs/architecture.md) for how the pieces fit, and [docs/decisions/](docs/decisions/) for why.

## Repository layout

```
hospital/
├── backend/            Express API (see backend/README.md)
│   ├── openapi.yaml    The API contract
│   └── src/
│       ├── modules/    One folder per hospital module (auth, settings, ...)
│       ├── audit/      Audit log
│       ├── common/     Router, validation, errors, pagination
│       ├── config/     Environment variables, checked at startup
│       └── database/   Prisma schema (one file per module), migrations, seed
├── frontend/           Next.js web app (see frontend/README.md)
│   ├── app/            Routes only
│   ├── features/       One folder per hospital module
│   ├── shared/         Components and helpers used by several features
│   └── providers/
├── docs/
│   ├── features.md         Feature list: what is v1 and what comes later
│   ├── architecture.md     How the system works
│   ├── decisions/          Short records of the big choices
│   └── design-system/      Copy of the Hospital design system
└── CLAUDE.md           Rules for Claude Code when working in this repo
```

## For developers

**Read in this order:** this README (run it), [docs/architecture.md](docs/architecture.md) (how it fits together), [CLAUDE.md](CLAUDE.md) (the binding rules, short), then the README of the app you are changing: [backend/README.md](backend/README.md) or [frontend/README.md](frontend/README.md). [docs/decisions/](docs/decisions/) explains why things are the way they are; [docs/features.md](docs/features.md) says what is in scope.

**How a change is made** (contract first, because the apps share no code):

1. Check the scope in `docs/features.md` (v1 or Later).
2. Describe the endpoint in `backend/openapi.yaml`.
3. Build it in the backend module: schema, route, controller, service, repository, test ([worked example](backend/README.md#worked-example-one-endpoint-every-layer)).
4. `npm run gen:api` in `frontend/`, then the feature's types, API call, hook and screen ([worked example](frontend/README.md#worked-example-a-list-page-with-a-form)).
5. Update the docs the change affects, and add a decision record for anything hard to reverse.
6. Run the checks below in both apps.

**The quality bar**, in short (details in CLAUDE.md):

- Every route states who may call it; the API enforces permissions, the UI only hides what a role cannot use.
- Patient data is never logged, every read and change of a patient record is audited, and clinical records are never deleted.
- Money is integer paise; times are stored in UTC and shown in the hospital's time zone.
- Edits use optimistic locking (`version`); creates are idempotent (`Idempotency-Key`).
- The UI uses the design tokens and shared components, works in the night-shift theme, and stays still under reduced motion.

**Checks before you finish:**

```bash
cd backend  && npm run typecheck && npm test
cd frontend && npm run lint && npx tsc --noEmit && npx next build
```

**Commits:** one topic per commit, a plain-English subject that says what changed ("Sort lists on the API with ?sort=field"), and a body that says why. Docs-only commits do not run CI.

## Getting started

### 1. Prerequisites

- **Node.js 24** or newer (`node -v`)
- **PostgreSQL 16+** running locally, with a user that can create databases
- npm (comes with Node)

### 2. API

```bash
cd backend
npm ci                     # also generates the Prisma client
cp .env.example .env       # then edit .env (see below)
npm run db:deploy          # creates the tables (as the owner, MIGRATION_DATABASE_URL)
npm run db:app-role        # creates the restricted login the API uses (DATABASE_URL)
npm run db:seed            # hospital, roles, permissions, ID formats, first Admin
npm run dev                # http://localhost:4100
```

In `backend/.env` set at least:

- `MIGRATION_DATABASE_URL`: the database owner, used only to create tables and the app login. Locally that is usually `postgres`: `postgresql://postgres:<your postgres password>@localhost:5432/hospital`
- `APP_DB_ROLE` and `APP_DB_PASSWORD`: the restricted login the API runs as, created by `npm run db:app-role`. The name must be lower case (default `hospital_app`); the password needs at least 16 characters
- `DATABASE_URL`: that same login: `postgresql://hospital_app:<APP_DB_PASSWORD>@localhost:5432/hospital`. The login name and password must match the two lines above
- `JWT_ACCESS_SECRET`: a long random string. Generate one with
  `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
- `FIELD_ENCRYPTION_KEY`: encrypts patient ID numbers. Generate one with
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`, and back it up: without it, stored ID numbers cannot be read
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: the first Admin login (password: 10+ characters, with a letter and a number)

Use the same database name in both URLs, letter for letter: PostgreSQL treats `Hospital` and `hospital` as two different databases. If a password contains `@`, `#`, `%` or `/`, write it URL-encoded (`@` as `%40`).

The API runs on port **4100** and the web app on **3100**, so they do not clash with other projects on the common 3000 and 4000. To change them, set `PORT` in `backend/.env` and `API_URL` in `frontend/.env.local`.

### 3. Web app

```bash
cd frontend
npm ci
npm run dev                # http://localhost:3100
```

Open http://localhost:3100: that is the hospital's public website. Choose **Staff login** and log in with the seeded Admin; staff land on their dashboard at `/dashboard`. You will be asked to change the password first. Fill in **Hospital profile** first (the public website shows its name, phone and address), **Departments**, **Services and prices** and **Taxes** under *Hospital setup* in the sidebar, and **Staff** and **Users** under *Staff and access*.

`npm ci` installs exactly the versions in `package-lock.json`. Use it rather than `npm install`, which can rewrite the lockfile under some personal npm settings (for example `legacy-peer-deps=true`).

### Troubleshooting

The API checks the database when it starts and logs either `Database connected` or one line saying what to fix:

| Log line starts with | Fix |
| --- | --- |
| `Database login failed for "hospital_app"` | The password in `DATABASE_URL` is wrong, or the login was never created: run `npm run db:app-role`. |
| `Cannot reach PostgreSQL` | Start PostgreSQL, or fix the host and port in `DATABASE_URL`. |
| `Database "..." does not exist` / `tables are missing` | Run `npm run db:deploy`. |

While the database is unavailable, the API answers `503 DATABASE_UNAVAILABLE`; it recovers on its own once the database is fixed.

### Or run everything with Docker

```bash
cp .env.example .env       # set the passwords and secrets
docker compose up --build  # PostgreSQL, migrations and seed, API, web app on http://localhost:3100
```

The `migrate` service applies migrations, creates the restricted `hospital_app` login and seeds, then exits; the API starts after it. Uploaded files and the database live in Docker volumes.

## Everyday commands

| Where | Command | What it does |
| --- | --- | --- |
| backend | `npm run dev` | Start the API and restart on changes |
| backend | `npm test` | Unit tests and the route and permission matrix (Vitest, no database) |
| backend | `npm run test:api` | Contract and concurrency tests against a running API on a test database |
| backend | `npm run typecheck` | TypeScript check |
| backend | `npm run db:migrate` | Create a migration after changing a schema file in `src/database/schema/` |
| backend | `npm run db:deploy` | Apply migrations |
| backend | `npm run db:app-role` | Create or update the API's restricted database login (run after the first deploy) |
| backend | `npm run db:seed` | Sync permissions and roles; safe to re-run |
| frontend | `npm run dev` | Start the web app |
| frontend | `npm run lint` | ESLint, including the feature-boundary rules |
| frontend | `npx tsc --noEmit` | TypeScript check |
| frontend | `npx next build` | Production build |
| frontend | `npm run gen:api` | Regenerate types from `backend/openapi.yaml` (checked by `tsc`) |

CI (`.github/workflows/ci.yml`) runs these checks on every push to `main` and every pull request, plus a migration drift check and the API tests against PostgreSQL. The Docker image builds run on version tags or by hand (see below).

## GitHub and CI

The project uses only free GitHub features. `.github/workflows/ci.yml` lints, typechecks and tests both apps on every push to `main` or `develop` and every pull request:

- Standard `ubuntu-latest` runners only. No larger, macOS or Windows runners (they cost money or use minutes at 2 to 10 times the rate), no paid Marketplace actions, no paid services.
- A private repository gets 2,000 free Actions minutes a month. To stay inside them, changes to docs alone do not run CI, each job stops after 15 to 20 minutes, and the Docker image build runs only on a version tag (`v1.2.0`) or when started by hand (Actions tab > CI > Run workflow).
- In the account's Billing settings, keep the Actions budget (spending limit) at $0: when the free minutes run out, CI pauses until next month instead of charging. A job that fails with a message about payments or the spending limit means the account has a billing problem (for example an expired card for another product, or used-up minutes), not that the code is broken.

### Development and production deploys

`.github/workflows/deploy.yml` runs after CI passes on a push: `develop` deploys to the **development** environment, `main` to **production**. It calls the hosts' deploy hooks, so build and runtime settings stay where they are (`backend/render.yaml` for the API on Render, the Vercel project for the web app).

Set up once, in GitHub Settings > Environments:

| Environment | Secrets | Variables | Protection |
| --- | --- | --- | --- |
| `development` | `RENDER_DEPLOY_HOOK_URL`, `VERCEL_DEPLOY_HOOK_URL` (of the dev services) | `API_HEALTH_URL`, `WEB_URL` | none |
| `production` | `RENDER_DEPLOY_HOOK_URL`, `VERCEL_DEPLOY_HOOK_URL` (of the live services) | `API_HEALTH_URL`, `WEB_URL` | Required reviewers; deployment branch `main` only |

- Render: service > Settings > Deploy Hook. Turn off Render's own auto-deploy on that service, or it deploys twice. Vercel: Project > Settings > Git > Deploy Hooks (one per branch); turn off automatic Git deploys for that branch, or deploy twice.
- A missing hook or health URL is skipped with a notice, not a failure.

#### Vercel project for the web app (once)

1. Vercel > Add New > Project > import the GitHub repo. Set **Root Directory** to `frontend`. Framework, install (`npm ci`) and build come from `frontend/vercel.json`.
2. Environment Variables, per environment (Production for `main`, Preview for `develop`):
   - `API_URL`: the Render API's base URL, e.g. `https://hospital-api.onrender.com` (no trailing `/api`). It is read at **build** time: `next.config.ts` forwards `/api/*` there, so the auth cookies stay same-origin. Change it, then redeploy.
3. On Render, set the API's `CORS_ORIGIN` to the Vercel URL, and `COOKIE_SECURE=true`.
4. Vercel deploys `main` straight from Git on every push (`vercel.json`), without waiting for CI; other branches get preview deploys. So leave `VERCEL_DEPLOY_HOOK_URL` unset in the `production` GitHub environment, or `main` deploys twice. To deploy only after a green CI run instead, set `"main": false` in `vercel.json` and add the hook (Project > Settings > Git > Deploy Hooks).
5. `regions: ["bom1"]` (Mumbai) keeps the server functions in India ([decision 0010](docs/decisions/0010-hosting-in-india.md)).
- Runtime settings (`NODE_ENV`, `COOKIE_SECURE`, `CORS_ORIGIN`, `DATABASE_URL`, `API_URL`...) stay in Render and Vercel, one set per environment, never in Actions or in the repo.
- Promote: merge `develop` into `main` with a pull request; after CI and the production approval, it deploys.

## Build status

The order comes from [docs/features.md](docs/features.md#build-order).

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Foundation | Login, roles and permissions, hospital settings, master data, audit log | Done |
| 2. Patients and staff | Registration and search, medical history, vitals, documents, patient card, staff profiles, fees, doctor schedules and leave | Done |
| + User management | Logins created from staff profiles, user pages, sessions and "log out everywhere", unlock, generated temporary passwords, My account | Done |
| + Hardening | Several roles per user, no privilege escalation, last-Admin lock, temporary passwords expire, server-side idle logout, restricted database login and append-only audit log, optimistic locking, idempotent creates, financial-year numbering, patient model gaps, ABDM registry IDs, contract tests, Docker and CI | Done |
| + Public website | Front page at `/` (hospital details, emergency number, departments, directions, staff login) from a public API endpoint; animated with Framer Motion and GSAP; a "page not found" screen | Done |
| + Store (inventory) | Items incl. surgical instruments, stock by batch with expiry, suppliers, goods received, department indents issued first-expiry-first, low-stock alerts, a full stock ledger; store overview (what to order, what is expiring), storage locations, stock adjustments and write-offs | Done |
| + Staff app UI | Home page hub with live counts, glass top bar and regrouped sidebar, HealingLoader and skeleton loading, toasts after saves, one DataTable for every list with server-side sorting, flowing night-shift theme change | Done |
| 3. OPD flow | Appointments and queue, billing (bills, payments, deposits, refunds, discounts with approval, daily collection), consultation and e-prescription with print, OPD bill from the visit | Done |
| + Patient record | Consents signed on screen or on paper, Appointments / Bills and payments / Services used tabs, a shared read-only link for the patient (decision 0016) | Done |
| 4. Lab and pharmacy | Lab: test master with ranges, orders from OPD and walk-in, samples, results with flags, verification by a second person, printed report. Pharmacy: medicines and batches, goods received, dispensing against OPD prescriptions with an allergy check, counter sales, returns against a sale, ward indents from IPD charged to the stay, low-stock and expiry lists | Done |
| 5. IPD flow | Wards, rooms, beds and tariffs, bed board, admission with deposit, transfers, notes, medication chart, running bill with room charges, discharge summary with print, final bill and clearance (unpaid balance needs a reason); emergency quick registration, triage, notes and nurse task list | Done |
| 6. Store and reports | Inventory; reports (daily summary, revenue, bed occupancy, pharmacy sales and stock value, pending dues) with Excel export; in-app notifications | Done |
| 7a. Wave 1: front office | Duplicate patient merge (decision 0020), wristband print, appointment channel and video-call mode, SMS outbox with resend (off until a provider is set, decision 0021), reminders, call next, waiting-room TV screen, enquiry desk, visitor and attendant passes with QR, tariffs by patient category, corporate clients, payer share, credit notes, cheque payments | Built, not yet tested |
| 7. Later additions | Insurance, OT and ICU, patient portal, HR, integrations, multi-branch | |

Still open: daily backups, background jobs (Redis), more end-to-end browser tests (admit to discharge is written), Go-live items are listed in [decision 0010](docs/decisions/0010-hosting-in-india.md).

## Open questions

These change tax, ID and compliance rules. Until answered, the app assumes India (₹, GST, `Asia/Kolkata`), one hospital with one branch, and a web app only.

- Which country is the hospital in?
- Roughly how many beds and daily OPD patients?
- One hospital or several branches?
- Web app only, or mobile apps too for v1?
