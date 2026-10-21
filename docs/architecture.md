# Architecture

How Hospita fits together. For the reasons behind each choice, see [decisions/](decisions/).

## The big picture

```
Browser ──► Next.js web app (frontend/, port 3000)
              │  pages, forms, tables
              │  /api/* is forwarded unchanged ▼
            Express API (backend/, port 4000)
              │  routes → controller → service → repository
              ▼
            PostgreSQL
```

- The browser only ever talks to the web app. `next.config.ts` rewrites `/api/*` to the API, so the API's auth cookies are same-origin and need no CORS.
- The API is a **modular monolith**: one process and one database, split into modules with strict boundaries. Any module can later become its own service without rewriting the others.
- The web app and the API share **no code or types**. Their only agreement is `backend/openapi.yaml`.

## Modules

Every hospital module has the same name on both sides:

| Module | Web app | API | Owns tables | Phase |
| --- | --- | --- | --- | --- |
| auth | `frontend/features/auth` | `backend/src/modules/auth` | `auth_user`, `auth_role`, `auth_role_permission`, `auth_permission`, `auth_refresh_token` | 1 |
| settings | `frontend/features/settings` | `backend/src/modules/settings` | `settings_hospital`, `settings_branch`, `settings_department`, `settings_tax`, `settings_service`, `settings_id_sequence` | 1 |
| audit | `frontend/features/audit` | `backend/src/audit` | `audit_log` | 1 |

Later modules (patients, staff, appointments, opd, billing, lab, pharmacy, beds, ipd, emergency, inventory, reports, notifications) follow the same pattern. The full map is in [features.md](features.md#module-map).

### Module boundaries

- A module's tables are touched only by that module's repository.
- Another module gets that data by calling the owning module's service, imported from its `index.ts`. Tables of different modules are not linked with Prisma relations; they hold plain UUID columns.
- Side effects in other modules (for example, a lab order adding a bill charge) will go through domain events once those modules exist.

## A request through the API

```
HTTP request
  → helmet, CORS, request id, logging, JSON body, cookies
  → authenticate        who is calling (access token from Bearer header or cookie)
  → route access rule   'public' | 'session' | 'authenticated' | { permission }
  → validate(...)       Zod parses body, query and params into req.valid
  → controller          one service call, sends JSON
  → service             business rules, transactions, audit entries
  → repository          the only code that runs Prisma queries
  → PostgreSQL
errors at any step → error handler → { code, message, details }
```

Responses:

- One record: `{ "data": { ... } }`
- A list: `{ "data": [ ... ], "meta": { "page", "pageSize", "total" } }`. Lists that can grow are always paginated and searched on the server.
- An error: `{ "code": "VALIDATION_ERROR", "message": "Some fields are missing or invalid.", "details": [ { "path", "message" } ] }`. `message` is written to be shown to staff.

## Authentication

1. **Login** (`POST /api/v1/auth/login`) checks the password (bcrypt). It sets three cookies:
   - `hs_access`: a JWT valid for 15 minutes, httpOnly, sent to `/api`.
   - `hs_refresh`: a random token, httpOnly, sent only to `/api/v1/auth`. Only its SHA-256 hash is stored.
   - `hs_session`: a non-secret hint that a session exists, read by the web app's `proxy.ts` to redirect to `/login`. The API never trusts it.

   Mobile apps or scripts can use the `accessToken` and `refreshToken` from the response body instead.
2. **Refresh**: when an API call returns 401, the web app's `apiRequest` calls `POST /auth/refresh` once and retries. Each refresh **rotates** the token. A session ends after 12 hours at most, however active the user is.
3. **Stolen token detection**: a refresh token that is reused after rotation ends its whole session. A reuse within 30 seconds is treated as two tabs refreshing together, not theft.
4. **Lockout**: 5 wrong passwords lock the account for 15 minutes. A per-IP limit also applies to the login endpoint.
5. **Temporary passwords**: new accounts and admin resets must change the password before anything else works (`PASSWORD_CHANGE_REQUIRED`).
6. **Inactivity**: the web app logs out after the hospital's idle limit (Hospital profile, default 15 minutes), with a one-minute warning. Activity in any tab counts.

## Permissions

- Permissions are strings such as `settings.masters.manage`. The catalog lives in code: `backend/src/modules/auth/permissions.ts`.
- A role is a bundle of permissions. Admins edit bundles on the Roles and permissions screen. The Admin role always has every permission, and the last active Admin cannot be deactivated or moved to another role.
- **Deny by default**: every API route must state its access rule, or it does not compile.
- The web app hides what a role cannot use (`usePermission`, `RequirePermission`, the sidebar), but the API is what enforces it.
- A permission change reaches logged-in users within 30 seconds (the session cache).

## Audit log

- Every change to users, roles and settings writes an `audit_log` row **in the same transaction** as the change, with field-by-field before and after values.
- Logins, failed logins, logouts and password changes are logged too, with IP and browser.
- Patient modules will also log every read of a patient record.
- The table is append-only: a database trigger rejects any UPDATE or DELETE.

## Human-readable IDs

MRNs, bill numbers, receipt numbers and similar come from `settings_id_sequence`, e.g. `MRN-2026-000123`.

- `settingsService.nextId(ctx, 'patient_mrn', tx)` takes the next number with an atomic `UPDATE ... RETURNING`, so two people registering at once never get the same MRN.
- Call it inside the transaction that saves the record, so a failed save does not use up a number.
- Admins can change the prefix, digits and year, and move the next number up (to continue from an old system), never down.
- Yearly numbering resets on 1 January in the hospital's time zone.

## Data conventions

| Rule | Why |
| --- | --- |
| UUID v7 ids; `created_at`, `updated_at`, `created_by`, `updated_by` on business tables | Traceability; ids sort by time |
| `hospital_id` and `branch_id` on business tables | Multi-branch later without migrating old data |
| Table names prefixed by module (`settings_tax`) | Clear ownership |
| Money in integer minor units (`price_minor` in paise) | No rounding errors |
| Tax rates in basis points (1800 = 18%) | Same |
| Times in UTC (`timestamptz`), shown in the hospital's time zone | One source of truth |
| Deactivate rather than delete; soft delete (`deleted_at`) for clinical and financial records | Never lose patient or money history |
| Bills keep the price and tax rate they were made with | Price changes affect new bills only |
| Schema changes only through committed Prisma migrations | Every environment matches |

## Web app structure

```
frontend/
├── app/                  Routes only: each page renders one feature component
│   ├── (auth)/           /login, /change-password (centred card, no sidebar)
│   └── (dashboard)/      Everything behind login, inside the staff layout
├── features/<module>/
│   ├── api/              Calls to the API, through apiRequest
│   ├── hooks/            TanStack Query hooks: the only way components get server data
│   ├── schemas/          Zod schemas for forms
│   ├── components/
│   ├── types.ts          Response types, matching openapi.yaml
│   └── index.ts          The only file other code may import
├── shared/               Used by several features, owned by none (cannot import features)
│   ├── components/       Button, Field, DataTable, Dialog, StatusPill, StaffShell, ...
│   ├── hooks/            usePermission, useDebouncedValue
│   ├── lib/              api-client, format, forms, session-context, theme
│   └── config/           navigation (sidebar links and their permissions)
├── providers/            TanStack Query client
└── proxy.ts              Redirects to /login when there is no session
```

ESLint enforces the boundaries: no imports of another feature's internal files, and nothing in `shared/` imports from `features/`.

The look follows the Hospita design system ([design-system/](design-system/)). Its tokens are CSS variables in `frontend/app/globals.css`, including the night-shift dark theme.
