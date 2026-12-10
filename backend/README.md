# Hospital API

The Express API behind Hospital. It runs TypeScript directly on Node 24 ([why](../docs/decisions/0004-typescript-runs-natively-on-node.md)), validates every request with Zod, and stores data in PostgreSQL through Prisma 7.

- **Contract:** [`openapi.yaml`](openapi.yaml), browsable at http://localhost:4100/api/docs while the API runs
- **How the system fits together:** [../docs/architecture.md](../docs/architecture.md)
- **Rules for new code:** [../CLAUDE.md](../CLAUDE.md) (short, binding) and [../docs/decisions/](../docs/decisions/) (why)

## Contents

- [Run it](#run-it) · [Scripts](#scripts) · [Environment variables](#environment-variables)
- [How a request flows](#how-a-request-flows) · [Folder structure](#folder-structure)
- [Worked example: one endpoint, every layer](#worked-example-one-endpoint-every-layer)
- [Adding a module](#adding-a-module) · [Adding an endpoint](#adding-an-endpoint-checklist) · [Conventions](#conventions)
- [Database workflow](#database-workflow) · [Tests](#tests) · [Debugging](#debugging) · [Common mistakes](#common-mistakes)

## Run it

You need Node 24+ and PostgreSQL 16+ (see the [root README](../README.md#getting-started) for creating the database and logins).

```bash
npm ci                 # exact versions from package-lock.json; also generates the Prisma client
cp .env.example .env   # fill in the database URLs, APP_DB_PASSWORD, secrets, SEED_ADMIN_* (see below)
npm run db:deploy      # apply migrations, as the owner (MIGRATION_DATABASE_URL)
npm run db:app-role    # create the restricted login the API runs as (DATABASE_URL)
npm run db:seed        # first hospital, branch, roles, permissions, ID formats, Admin user
npm run dev            # http://localhost:4100, restarts on changes
```

Check it is up: http://localhost:4100/api/health returns `{"status":"ok","database":"ok"}`. On start the log says `Database connected`, or one line saying what to fix (see [Debugging](#debugging)).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start, and restart on any change in `src/`, `.env` or `openapi.yaml` |
| `npm start` | Start for production |
| `npm test` | Unit tests and the route and permission matrix (Vitest + Supertest, no database) |
| `npm run test:watch` | The same, re-running on every change |
| `npm run test:api` | Contract and concurrency tests against a running API on a test database (see [Tests](#tests)) |
| `npm run typecheck` | `tsc`, types only (Node runs the code; nothing is compiled) |
| `npm run db:generate` | Regenerate the Prisma client after editing the schema |
| `npm run db:migrate -- --name x` | Create a new migration file only, for review; apply it with `db:deploy` ([docs/migrations.md](../docs/migrations.md)) |
| `npm run db:shadow` | Start the throwaway Docker Postgres that Prisma uses as its shadow database |
| `npm run db:check` | Fail if the schema and migrations differ, timestamps clash, or a pushed migration was edited |
| `npm run db:deploy` | Apply committed migrations (any environment) |
| `npm run db:app-role` | Create or update the restricted login the API runs as ([decision 0009](../docs/decisions/0009-restricted-database-login.md)) |
| `npm run db:seed` | Create missing system data and sync permissions. Safe to re-run |
| `npm run db:reset-roles` | Put every default role back to its default permissions |
| `npm run db:studio` | Browse the database in Prisma Studio |

## Environment variables

The API checks its own variables at startup (`src/config/env.ts`) and refuses to start if one is missing or invalid. `MIGRATION_DATABASE_URL`, `APP_DB_*` and `SEED_*` are read only by the `db:` scripts. `.env.example` lists them all.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | (required) | PostgreSQL connection the API runs as: the restricted `hospital_app` login |
| `MIGRATION_DATABASE_URL` | `DATABASE_URL` | The database owner, for migrations and `db:app-role` |
| `APP_DB_ROLE`, `APP_DB_PASSWORD` | `hospital_app`, (required) | The login `db:app-role` creates or updates. Lower-case name; password at least 16 characters. Must match the login in `DATABASE_URL` |
| `JWT_ACCESS_SECRET` | (required) | Signs access tokens. At least 32 random characters |
| `FIELD_ENCRYPTION_KEY` | (required) | 32 random bytes, base64. Encrypts patient ID numbers. Back it up |
| `PORT` | `4100` | HTTP port |
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `LOG_LEVEL` | `info` | Pino log level (`debug` for more detail) |
| `CORS_ORIGIN` | `http://localhost:3100` | Origin allowed to call the API directly |
| `ACCESS_TOKEN_TTL_MINUTES` | `15` | Access token lifetime |
| `REFRESH_TOKEN_TTL_HOURS` | `12` | Longest a session can last |
| `COOKIE_SECURE` | `false` | `true` in production (HTTPS only cookies) |
| `LOGIN_MAX_FAILED_ATTEMPTS` | `5` | Wrong passwords before lockout (`0` = never lock, for local development) |
| `LOGIN_LOCK_MINUTES` | `15` | Lockout length |
| `TEMPORARY_PASSWORD_TTL_HOURS` | `72` | A temporary password stops working after this |
| `STORAGE_DRIVER` | `local` | Where uploaded files go. Only `local` for now |
| `STORAGE_LOCAL_DIR` | `uploads` | Folder for uploaded files (git-ignored). Back it up with the database |
| `UPLOAD_MAX_MB` | `10` | Largest upload allowed |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | | First Admin, used by `db:seed` only when no Admin exists |
| `SEED_HOSPITAL_NAME`, `SEED_COUNTRY`, `SEED_TIMEZONE`, `SEED_CURRENCY` | | Placeholders for the first hospital profile |

The API trusts `X-Forwarded-For` only from loopback and private addresses (the web app's container). The public HTTPS proxy in front must set `X-Forwarded-For` to the client's IP, or rate limits and the audit log see the proxy's address.

## How a request flows

```
HTTP request
  → requestContext        request id (x-request-id), IP; req.ctx
  → authenticate          reads the access-token cookie; loads user, roles, permissions (30 s cache)
  → createRouter guard    the route's access rule: 'public' | 'session' | 'authenticated' | { permission }
  → idempotency           logged-in POSTs with an Idempotency-Key replay the first success
  → controller            validate({ body, query, params }) → req.valid; one service call
  → service               business rules; prisma.$transaction; auditService.record(..., tx)
  → repository            the only code that runs Prisma queries for this module's tables
  → PostgreSQL            as the restricted hospital_app login
errors anywhere → error-handler → { code, message, details }   (503 DATABASE_UNAVAILABLE when the DB is down)
```

Layers are never skipped: a controller does not call a repository, and a module never queries another module's tables (it calls that module's service through its `index.ts`). Cross-module side effects go through domain events (`src/common/events.ts`), handled inside the publisher's transaction.

## Folder structure

```
backend/
├── openapi.yaml               The API contract (update it first)
├── prisma.config.ts           Where Prisma finds the schema, migrations and seed
├── vitest.config.ts           Unit tests (vitest.api.config.ts: the API tests)
└── src/
    ├── server.ts              Starts the HTTP server, checks the database, shuts down cleanly
    ├── app.ts                 Builds the Express app and mounts every module's routes
    ├── config/env.ts          Environment variables, validated
    ├── common/
    │   ├── router.ts          createRouter(): every route must state its access rule
    │   ├── validate.ts        validate({ body, query, params }, handler)
    │   ├── errors.ts          AppError and helpers (notFound, forbidden, conflict, businessRule ...)
    │   ├── error-handler.ts   Turns every error into { code, message, details }
    │   ├── pagination.ts      page / pageSize / search, sortQuery + orderByFor for ?sort=, the list response shape
    │   ├── request-context.ts req.ctx: request id, IP, logged-in user
    │   ├── idempotency.ts     Idempotency-Key handling for create requests (applied by the router)
    │   ├── optimistic-lock.ts assertVersion, versionWhere, bumpVersion for editable records
    │   ├── field-encryption.ts Encrypt sensitive fields; blind index for lookups
    │   ├── file-storage.ts    Where uploaded files are kept; file type check
    │   ├── phone.ts           Indian phone numbers: validate and normalize
    │   └── logger.ts          Pino; request lines without query strings, headers or bodies
    ├── audit/                 Audit log: auditService.record(), diffChanges(), GET /audit-logs
    ├── database/
    │   ├── schema/            The database schema, one .prisma file per module
    │   ├── migrations/        Committed SQL migrations (never edit one that has run)
    │   ├── seed.ts            System data
    │   ├── app-role.ts        Creates the restricted login (npm run db:app-role)
    │   ├── client.ts          The Prisma client and the Db type
    │   ├── connection-problem.ts  One-line, password-free explanation of "cannot use the database" errors
    │   └── generated/         Generated Prisma client (not committed)
    ├── modules/
    │   ├── accounts/        Double-entry chart of accounts, vouchers, trial balance, day-end posting, Tally export
    │   ├── ai/              Switch-controlled AI clinical drafting helpers and token usage telemetry
    │   ├── ambulance/       Dispatch board, trip timeline and billing, fleet fitness and crew
    │   ├── appointments/    Doctor slots (from staff schedules), bookings, walk-ins, queue, waiting-room display
    │   ├── assets/          Biomedical equipment register, preventive maintenance, calibrations and breakdowns
    │   ├── auth/            Login, rotating refresh sessions, users, 23 default roles, 140+ permissions
    │   ├── beds/            Wards, rooms, beds, tariffs, the bed board, assignments and room-charge days
    │   ├── billing/         Bills, tariffs, corporates, payments, deposits, refunds, credit notes, daily collection
    │   ├── bloodbank/       Donors, screening, component bag inventory, cross-match, issue and reactions
    │   ├── crm/             Enquiries, follow-ups, campaigns, referral sources and complaints desk
    │   ├── cssd/            Sterile instrument sets, autoclave steriliser cycles, indicators and load recall
    │   ├── diet/            Diet masters, inpatient diet orders and ward-wise kitchen meal tracking
    │   ├── emergency/       Quick registration, Manchester triage (1-5), notes, disposition, MLC register, nurse tasks
    │   ├── emr/             Longitudinal patient clinical summary and active problem list
    │   ├── frontdesk/       Hospital enquiry desk, visitor and attendant passes
    │   ├── housekeeping/    Cleaning requests, checklists and automatic discharge bed cleaning
    │   ├── hr/              Shifts, weekly duty roster, attendance, leave, credentials and monthly payroll
    │   ├── icu/             Hourly ICU flowsheet, computed MAP, ventilator settings and urine output
    │   ├── insurance/       Insurers/TPAs, patient policies, admission pre-auths, claims and settlements
    │   ├── inventory/       Central store: items, batches, locations, PO approvals, GRNs, indents, vendor returns
    │   ├── ipd/             Admissions, transfers, notes, medication chart, running bill, discharge summary & clearance
    │   ├── lab/             Test master, packages, orders, samples, results, dual-person verification, outsourced tracking
    │   ├── mis/             Executive KPIs, doctor performance and aggregated disease statistics
    │   ├── mortuary/        Cold chambers, body register, death certificate details and relative/police release
    │   ├── notifications/   In-app staff alerts and SMS/WhatsApp outbox via domain events
    │   ├── nursing/         SBAR shift handovers and 24-hour fluid intake/output chart
    │   ├── opd/             Consultations: notes, diagnosis, e-prescriptions, orders, visit bill
    │   ├── ot/              Operation theatres, non-overlapping bookings, WHO safety checklist, op notes & addenda
    │   ├── patients/        Registration, duplicate merge, medical history, vitals, documents, consents, timeline
    │   ├── pharmacy/        Medicines, FEFO batches, dispensing, ward indents, counter sales, returns, NDPS register
    │   ├── portal/          Expiring patient share links, family access approvals and portal feedback
    │   ├── quality/         NABH incidents (RCA/CAPA), monthly quality indicators and compliance audits
    │   ├── radiology/       Imaging orders, worklist, reports, dual verification, addenda and PACS viewer link
    │   ├── reports/         Daily summary, revenue, occupancy, pharmacy, pending dues; Excel export
    │   ├── settings/        Hospital profile (and public view), departments, taxes, services, ID formats
    │   ├── specialty/       Antenatal care (ANC), haemodialysis sessions and physiotherapy plans
    │   ├── staff/           Staff profiles, consultation fees, weekly schedule, leave
    │   └── sysadmin/        System status, migrations, service switches, announcements and backup logs
    └── test/                  Test helpers: mocked database, request context, OpenAPI contract check
```

## Worked example: one endpoint, every layer

`POST /api/v1/settings/departments`, as it is in the code today.

**1. Contract** (`openapi.yaml`): the path, request body, responses, and `Permission: settings.masters.manage` in the description. `routes.test.ts` fails if a route is missing here.

**2. Schema** (`settings.schemas.ts`): Zod validates and types the input.

```ts
export const createDepartmentBody = z.object({
  code,
  name,
  kind: z.enum(DEPARTMENT_KINDS),
});
```

**3. Route** (`settings.routes.ts`): the access rule is required; there is no default.

```ts
const manage = { permission: 'settings.masters.manage' } as const;
r.post('/settings/departments', manage, c.createDepartment);
```

**4. Controller** (`settings.controller.ts`): HTTP only. Validate, call one service method, shape the response.

```ts
createDepartment: validate({ body: createDepartmentBody }, async (req, res) => {
  res.status(201).json({ data: await settingsService.createDepartment(authed(req.ctx), req.valid.body) });
}),
```

**5. Service** (`settings.service.ts`): the business rules, one transaction, and the audit entry inside it.

```ts
async createDepartment(ctx: AuthedContext, input: CreateDepartmentInput) {
  return prisma.$transaction(async (tx) => {
    const department = await repo.createDepartment({ ...input, ...stamp(ctx), branchId: ctx.user.branchId }, tx);
    await auditService.record(ctx, { action: 'create', entity: 'department', entityId: department.id, summary: `Created department ${department.name}` }, tx);
    return department;
  });
},
```

**6. Repository** (`settings.repository.ts`): Prisma only, and it accepts the transaction.

```ts
async createDepartment(data: Prisma.DepartmentUncheckedCreateInput, db: Db = prisma) {
  return db.department.create({ data });
},
```

**7. Test** (`settings.service.test.ts`): the repository is mocked; assert the rule, not Prisma.

```ts
it('saves the price in minor units, scoped to the branch', async () => {
  vi.mocked(repo.findTax).mockResolvedValue({ id: 'tax-1', isActive: true } as never);
  vi.mocked(repo.createService).mockImplementation(async (data) => ({ id: 'svc-1', ...data }) as never);
  await settingsService.createService(ctx, input);
  expect(vi.mocked(repo.createService).mock.calls[0]![0]).toMatchObject({ priceMinor: 30000, branchId: ctx.user.branchId });
});
```

## Adding a module

Using `patients` as the example:

1. **Scope**: check [docs/features.md](../docs/features.md) for what is v1.
2. **Contract**: add the endpoints and schemas to `openapi.yaml`.
3. **Tables**: add a `src/database/schema/<module>.prisma` file with models mapped to `<module>_*` tables, with `hospitalId`, `branchId`, `createdBy`, `updatedBy`, timestamps and, for clinical records, `deletedAt`. Cross-module references are plain UUID columns, never Prisma relations. Run `npm run db:migrate -- --name patients`.
4. **Permissions**: add keys such as `opd.read` to `src/modules/auth/permissions.ts` and to the default role bundles, then run `npm run db:seed`. Existing roles receive a new permission if their default bundle includes it; an admin's own changes to roles are left alone.
5. **Module folder** `src/modules/patients/`:
   - `patients.schemas.ts`: Zod schemas for body, query and params
   - `patients.repository.ts`: Prisma queries only; every method takes an optional `db: Db`
   - `patients.service.ts`: business rules; writes inside `prisma.$transaction`, each with `auditService.record(ctx, ..., tx)`
   - `patients.controller.ts`: `validate(...)` plus one service call
   - `patients.routes.ts`: `createRouter()` with an access rule per route
   - `patients.service.test.ts`: unit tests with the repository mocked
   - `index.ts`: exports the service for other modules (never the routes)
6. **Mount** the routes in `src/app.ts`.
7. **Check**: `npm run typecheck` and `npm test`; then `npm run gen:api` in `frontend/`.

## Adding an endpoint (checklist)

- [ ] `openapi.yaml`: path, parameters (including `sort` for lists), request and response schemas, `Permission: ...` in the description
- [ ] Zod schema in `<module>.schemas.ts`; a list extends `paginationQuery`
- [ ] Route with an access rule; a new permission is added to `permissions.ts` and seeded
- [ ] Controller: `validate(...)` plus one service call; `201` for creates
- [ ] Service: rules, transaction, audit entry (with `patientId` on anything about a patient)
- [ ] Repository method taking `db: Db = prisma`
- [ ] Editable record: `version` in the body, `assertVersion`, `versionWhere` / `bumpVersion`
- [ ] A unit test for each rule; `npm test` (the route matrix checks the access rule and the contract entry)
- [ ] Frontend: `npm run gen:api`, then the feature's types and `contract-check.ts`

## Conventions

- Services take `ctx: AuthedContext` first (`authed(req.ctx)` in controllers). It carries the user, hospital, branch and request id.
- Throw `AppError` helpers from services. `businessRule('CODE', 'What to do next')` gives a 422 with a message staff can act on. Messages are shown to staff as written.
- Record numbers (MRN, bill number) come from `settingsService.nextId(ctx, key, tx)`, inside the saving transaction.
- Never select or log `password_hash` or tokens. The logger already redacts auth headers, cookies and password fields, and never logs query strings or bodies (they can hold patient names).
- Patient reads must be audited too (`action: 'read'`, with `patientId`).
- A list endpoint extends `paginationQuery` with `sort: sortQuery(['name', 'code'])` (only columns staff need, ideally indexed), orders with `orderByFor(query.sort, { name: (d) => ({ name: d }), ... }, [usual order])`, and documents the `sort` enum in `openapi.yaml`. Nullable columns sort with `{ sort: d, nulls: 'last' }`.
- An editable record gets a `version Int @default(1)` column. Its update schema includes `version`, the service calls `assertVersion`, and the repository updates with `where: { id, ...versionWhere(v) }` and `data: { ...bumpVersion }`. See `src/common/optimistic-lock.ts`.
- Money is stored in minor units (paise) as integers, tax rates in basis points, times in UTC.
- Imports use `.ts` extensions and `import type` for types; no enums, namespaces or constructor parameter properties (Node strips types, it does not compile them).
- `package.json` `overrides` force patched versions of two indirect dependencies the newest upstream releases still pin: `effect` (pinned by Prisma's CLI config) and `uuid` (used by `exceljs`). Remove each override once Prisma or exceljs ships the fix, then check `npm audit`. Never run `npm audit fix --force`: it downgrades Prisma and exceljs.

## Database workflow

| Task | How |
| --- | --- |
| Change the schema | Edit `src/database/schema/<module>.prisma`, then `npm run db:migrate -- --name what_changed` |
| Apply migrations (any machine) | `npm run db:deploy` (runs as `MIGRATION_DATABASE_URL`) |
| After adding tables | `npm run db:app-role` grants them to the app login (tables added later in an existing module schema are granted automatically; a new schema needs `db:app-role` again) |
| New permission or role bundle | `npm run db:seed` |
| Look at the data | `npm run db:studio` |

- Migrations are committed and never edited once applied anywhere: Prisma refuses to deploy a changed migration. Write a new one instead.
- Each module's tables live in its own Postgres schema (`billing.billing_bill`, [decision 0024](../docs/decisions/0024-schema-per-module-and-generated-migrations.md)); a new module adds its schema to `schemas` in `schema.prisma`, then re-runs `db:app-role` after deploying.
- `npm run db:check` checks that the schema files and the migrations agree, before every push ([docs/migrations.md](../docs/migrations.md)).
- The app login cannot change the schema and cannot UPDATE or DELETE `audit_log` ([decision 0009](../docs/decisions/0009-restricted-database-login.md)).

## Tests

`npm test` runs every `src/**/*.test.ts` file. Unit tests mock the module's repository and `database/client.ts` (see `src/test/mock-db.ts`), so they need no database. `src/app.test.ts` checks the shared rules over HTTP: default deny, permission errors, the temporary-password block and the error shape.

`src/routes.test.ts` walks every registered route (`routeTable` in `common/router.ts`): each one must refuse a request without a login, without its permission, and with a temporary password still to change; each must be in `openapi.yaml`, with its permission named in the description; and `openapi.yaml` may not list an operation that does not exist. Public routes are exempt from the login checks.

`npm run test:api` runs `src/**/*.api-test.ts` against a running API and a real database (`API_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). Every response is validated against `openapi.yaml` (`src/test/contract.ts`), where every documented response property must be present unless marked `x-optional: true`, so a renamed field fails. It also checks the rules that only show under concurrency: ten registrations at once get ten MRNs, an idempotent create sent five times at once creates once, three simultaneous saves from one version let one through, and two Admins deactivating each other leave one. It creates data, so run it against a test database.

To run one file while working: `npx vitest run src/modules/settings/settings.service.test.ts`.

## Debugging

| Symptom | Where to look |
| --- | --- |
| `Database login failed for "hospital_app"` at startup | The password in `DATABASE_URL` vs `APP_DB_PASSWORD`; run `npm run db:app-role` |
| `Cannot reach PostgreSQL` | PostgreSQL is not running, or the host or port in `DATABASE_URL` is wrong |
| `tables are missing` / `does not exist` | `npm run db:deploy` |
| `401` on every call | The access cookie expired. The web app refreshes it on its own; any other client must log in again |
| `403 FORBIDDEN` | The user's roles lack the route's permission (`GET /api/v1/auth/me` lists them) |
| `409 STALE_RECORD` | Someone saved the record first; reload and retry with the new `version` |
| A `500` | The log line `Unhandled error` carries a `requestId`; the client gets the same id in `details` |

Every log line has the request id, and the response carries it in the `x-request-id` header. Set `LOG_LEVEL=debug` for more detail.

## Common mistakes

- Forgetting `tx` when calling a repository inside `prisma.$transaction`: the write escapes the transaction.
- Calling another module's repository: use its exported service instead.
- Adding a route without updating `openapi.yaml`: `routes.test.ts` fails.
- Editing an applied migration: write a new one.
- Logging a patient object or a search term: log ids only.
- Returning a decrypted ID number, or putting one in an audit entry: only the last 4 digits ever leave the service.
