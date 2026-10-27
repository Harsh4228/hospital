# Hospital API

The Express API behind Hospital. It runs TypeScript directly on Node 24 ([why](../docs/decisions/0004-typescript-runs-natively-on-node.md)) and stores data in PostgreSQL through Prisma 7.

- API contract: [`openapi.yaml`](openapi.yaml), browsable at http://localhost:4100/api/docs while the API runs
- How it works: [../docs/architecture.md](../docs/architecture.md)
- Rules for new code: [../CLAUDE.md](../CLAUDE.md)

## Run it

```bash
npm ci                 # also generates the Prisma client
cp .env.example .env   # fill in the database URLs, APP_DB_PASSWORD, secrets, SEED_ADMIN_* (see below)
npm run db:deploy      # apply migrations, as the owner (MIGRATION_DATABASE_URL)
npm run db:app-role    # create the restricted login the API runs as (DATABASE_URL)
npm run db:seed        # first hospital, branch, roles, permissions, ID formats, Admin user
npm run dev            # http://localhost:4100, restarts on changes
```

Check it is up: http://localhost:4100/api/health returns `{"status":"ok","database":"ok"}`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start, and restart on any change in `src/`, `.env` or `openapi.yaml` |
| `npm start` | Start for production |
| `npm test` | Unit tests and the route and permission matrix (Vitest + Supertest, no database) |
| `npm run test:watch` | The same, re-running on every change |
| `npm run test:api` | Contract and concurrency tests against a running API on a test database (see Tests) |
| `npm run typecheck` | `tsc`, types only |
| `npm run db:generate` | Regenerate the Prisma client after editing the schema |
| `npm run db:migrate` | Create and apply a new migration (development) |
| `npm run db:deploy` | Apply committed migrations (any environment) |
| `npm run db:app-role` | Create or update the restricted login the API runs as (see decision 0009) |
| `npm run db:seed` | Create missing system data and sync permissions. Safe to re-run |
| `npm run db:studio` | Browse the database in Prisma Studio |

## Environment variables

The API checks its own variables at startup (`src/config/env.ts`) and refuses to start if one is missing or invalid. `MIGRATION_DATABASE_URL`, `APP_DB_*` and `SEED_*` are read only by the `db:` scripts. `.env.example` lists them all.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | (required) | PostgreSQL connection the API runs as: the restricted `hospital_app` login in production |
| `MIGRATION_DATABASE_URL` | `DATABASE_URL` | The database owner, for migrations and `db:app-role` |
| `APP_DB_ROLE`, `APP_DB_PASSWORD` | `hospital_app`, (required) | The login `db:app-role` creates or updates. Lower-case name; password at least 16 characters. Must match the login in `DATABASE_URL` |
| `TEMPORARY_PASSWORD_TTL_HOURS` | 72 | A temporary password stops working after this |
| `JWT_ACCESS_SECRET` | (required) | Signs access tokens. At least 32 random characters |
| `PORT` | `4100` | HTTP port |
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `LOG_LEVEL` | `info` | Pino log level |
| `CORS_ORIGIN` | `http://localhost:3100` | Origin allowed to call the API directly |
| `ACCESS_TOKEN_TTL_MINUTES` | `15` | Access token lifetime |
| `REFRESH_TOKEN_TTL_HOURS` | `12` | Longest a session can last |
| `COOKIE_SECURE` | `false` | `true` in production (HTTPS only cookies) |
| `LOGIN_MAX_FAILED_ATTEMPTS` | `5` | Wrong passwords before lockout |
| `LOGIN_LOCK_MINUTES` | `15` | Lockout length |
| `FIELD_ENCRYPTION_KEY` | (required) | 32 random bytes, base64. Encrypts patient ID numbers. Back it up |
| `STORAGE_DRIVER` | `local` | Where uploaded files go. Only `local` for now |
| `STORAGE_LOCAL_DIR` | `uploads` | Folder for uploaded files (git-ignored). Back it up with the database |
| `UPLOAD_MAX_MB` | `10` | Largest upload allowed |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | | First Admin, used by `db:seed` only when no Admin exists |
| `SEED_HOSPITAL_NAME`, `SEED_COUNTRY`, `SEED_TIMEZONE`, `SEED_CURRENCY` | | Placeholders for the first hospital profile |

## Folder structure

```
backend/
├── openapi.yaml               The API contract
├── prisma.config.ts           Where Prisma finds the schema, migrations and seed
├── vitest.config.ts
└── src/
    ├── server.ts              Starts the HTTP server
    ├── app.ts                 Builds the Express app and mounts every module's routes
    ├── config/env.ts          Environment variables, validated
    ├── common/
    │   ├── router.ts          createRouter(): every route must state its access rule
    │   ├── validate.ts        validate({ body, query, params }, handler)
    │   ├── errors.ts          AppError and helpers (notFound, conflict, businessRule ...)
    │   ├── error-handler.ts   Turns every error into { code, message, details }
    │   ├── pagination.ts      page / pageSize / search, sortQuery + orderByFor for ?sort=, the list response shape
    │   ├── request-context.ts req.ctx: request id, IP, logged-in user
    │   ├── field-encryption.ts Encrypt sensitive fields; blind index for lookups
    │   ├── file-storage.ts    Where uploaded files are kept; file type check
    │   ├── idempotency.ts     Idempotency-Key handling for create requests (applied by the router)
    │   ├── optimistic-lock.ts assertVersion, versionWhere, bumpVersion for editable records
    │   ├── phone.ts           Indian phone numbers: validate and normalize
    │   └── logger.ts          Pino, with secrets redacted
    ├── audit/                 Audit log: auditService.record(), diffChanges(), GET /audit-logs
    ├── database/
    │   ├── schema/            The database schema, one .prisma file per module
    │   ├── migrations/        Committed SQL migrations
    │   ├── seed.ts            System data
    │   ├── client.ts          The Prisma client and the Db type
    │   ├── connection-problem.ts  One-line, password-free explanation of "cannot use the database" errors
    │   └── generated/         Generated Prisma client (not committed)
    ├── modules/
    │   ├── auth/              Login, sessions, users, roles, permissions
    │   ├── settings/          Hospital profile, departments, taxes, services, ID formats
    │   ├── patients/          Registration, search, medical history, vitals, documents, timeline
    │   └── staff/             Staff profiles, consultation fees, weekly schedule, leave
    └── test/                  Test helpers: mocked database, request context, OpenAPI contract check
```

## Adding a module

Using `patients` as the example:

1. **Scope**: check [docs/features.md](../docs/features.md) for what is v1.
2. **Contract**: add the endpoints and schemas to `openapi.yaml`.
3. **Tables**: add a `src/database/schema/<module>.prisma` file with models mapped to `<module>_*` tables, with `hospitalId`, `branchId`, `createdBy`, `updatedBy`, timestamps and, for clinical records, `deletedAt`. Run `npm run db:migrate -- --name patients`.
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
7. **Check**: `npm run typecheck` and `npm test`.

## Conventions

- Services take `ctx: AuthedContext` first (`authed(req.ctx)` in controllers). It carries the user, hospital, branch and request id.
- Throw `AppError` helpers from services. `businessRule('CODE', 'What to do next')` gives a 422 with a message staff can act on.
- Record numbers (MRN, bill number) come from `settingsService.nextId(ctx, key, tx)`, inside the saving transaction.
- Never select or log `password_hash` or tokens. The logger already redacts auth headers, cookies and password fields.
- Patient reads must be audited too (`action: 'read'`, with `patientId`).
- A list endpoint extends `paginationQuery` with `sort: sortQuery(['name', 'code'])` (only columns staff need, ideally indexed), orders with `orderByFor(query.sort, { name: (d) => ({ name: d }), ... }, [usual order])`, and documents the `sort` enum in `openapi.yaml`. Nullable columns sort with `{ sort: d, nulls: 'last' }`.
- An editable record gets a `version Int @default(1)` column. Its update schema includes `version`, the service calls `assertVersion`, and the repository updates with `where: { id, ...versionWhere(v) }` and `data: { ...bumpVersion }`. See `src/common/optimistic-lock.ts`.

## Tests

`npm test` runs every `src/**/*.test.ts` file. Unit tests mock the module's repository and `database/client.ts` (see `src/test/mock-db.ts`), so they need no database. `src/app.test.ts` checks the shared rules over HTTP: default deny, permission errors, the temporary-password block and the error shape.

`src/routes.test.ts` walks every registered route (`routeTable` in `common/router.ts`): each one must refuse a request without a login, without its permission, and with a temporary password still to change; each must be in `openapi.yaml`, with its permission named in the description; and `openapi.yaml` may not list an operation that does not exist.

`npm run test:api` runs `src/**/*.api-test.ts` against a running API and a real database (`API_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). Every response is validated against `openapi.yaml` (`src/test/contract.ts`), where every documented response property must be present unless marked `x-optional: true`, so a renamed field fails. It also checks the rules that only show under concurrency: ten registrations at once get ten MRNs, an idempotent create sent five times at once creates once, three simultaneous saves from one version let one through, and two Admins deactivating each other leave one. It creates data, so run it against a test database.
