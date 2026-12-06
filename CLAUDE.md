# Hospital: hospital management system

One repo, two independent apps: `frontend/` (Next.js App Router) and `backend/` (Express.js, a modular monolith). TypeScript on both sides. PostgreSQL via Prisma, Redis + BullMQ for jobs.

The apps share **no code or types**. They agree only on the HTTP API, documented in `backend/openapi.yaml`. Each side validates its own data with its own Zod schemas.

Before writing Next.js code, read `frontend/AGENTS.md`: this Next.js version differs from training data.

Docs: `README.md` (setup, build status), `docs/architecture.md` (how it works), `docs/decisions/` (why; add a numbered record for any hard-to-reverse choice), `docs/features.md` (scope), `backend/README.md` and `frontend/README.md` (structure, adding a module). Keep them current when behaviour changes. Never run `npm audit fix --force` in `frontend/` (see decision 0006).

## Architecture rules

- Feature-based on both sides. Each hospital module (auth, settings, patients, staff, appointments, opd, billing, lab, pharmacy, beds, ipd, emergency, inventory, reports, notifications) has the same name in `frontend/features/<module>` and `backend/src/modules/<module>`.
- Build a new feature inside its module folder. Do not create top-level folders like `components/` or `services/` for feature code.

### Frontend (frontend/)
- `app/` is routing only. Pages are thin: fetch, check permission, render components from `features/`.
- Feature layout: `components/`, `hooks/`, `api/`, `schemas/`, `types.ts`, `index.ts`.
- A feature is imported only through its `index.ts`. Never import another feature's internal files.
- Code used by 2+ features goes in `shared/` (components, hooks, lib, config). Providers live in `providers/`.
- Server data only via TanStack Query hooks in `features/<module>/hooks`. No raw fetch in components.
- Forms: React Hook Form + a Zod schema in `features/<module>/schemas`.
- API response types live in `features/<module>/types.ts`, written to match `backend/openapi.yaml`.
- UI: Tailwind CSS with the design tokens in `app/globals.css` (`bg-surface`, `text-ink-muted`, `border-border-strong`...). Reuse `shared/components` (catalogue in `shared/components/README.md`); no raw hex colors. shadcn/ui is not installed.
- Motion: Framer Motion (`motion/react`) for component motion, GSAP (from `shared/lib/gsap.ts`) for timelines (decision 0013). Timing from `shared/lib/motion.ts`; routine motion under ~0.5 s; one library per element; every animation off under reduced motion.
- Routes: `/` is the public website (`app/(public)`, only `GET /public/hospital`), staff home is `/dashboard`; `proxy.ts` lists the public paths.
- SCSS only as a `.module.scss` next to a component with complex animation or illustration (decision 0012, e.g. `HealingLoader`); tokens as `var(--...)`, animations off under reduced motion.
- Loading: `PageSkeleton`/`ContentSkeleton`/`SkeletonList` and DataTable placeholder rows, never the bare word "Loading". Short success feedback: `toast()` from `shared/lib/toast.ts`.
- Talk to the API only through `shared/lib/api-client.ts` (`apiRequest`), from a feature's `api/` file. The browser calls this app's `/api/*`, which `next.config.ts` forwards to the backend, so auth cookies stay same-origin.
- Page-level permission gate: wrap the page in `<RequirePermission permission="...">`. Add new sidebar links to `shared/config/navigation.ts` with their permission.
- A page that needs several features composes them through props/slots (see `app/(dashboard)/settings/users/[id]/page.tsx`); features import each other only through `index.ts`, and never in a cycle.
- `shared/` never imports from `features/` (lint enforced). Session info for shared code comes from `shared/lib/session-context.tsx`.
- Cache Components is on: keep client-only reads (`window`, `localStorage`, search params) out of render; use `useSyncExternalStore` or effects.
- Hide UI by permission with `usePermission(...)`; the API still enforces it.
- Lists are server-paginated, server-searched and server-sorted (`?sort=field` / `-field`, allowed columns per list via `sortQuery` in `common/pagination.ts`). Every table is the shared `DataTable`, configured by props, with `useListState`.

### UI design (Hospital design system)
Source of truth: https://claude.ai/artifact/6mmfQuzqXHvreG2QAyEyFt. A copy lives in `docs/design-system/project/`; read its `README.md`, `tokens.json`, `components/bundle.css` and the component READMEs before building UI.
- Tokens are CSS custom properties in `frontend/app/globals.css`, mapped into Tailwind's theme. Dark theme ("night shift") switches with `data-theme="dark"` on `<html>`, as a user setting.
- Calm by default: `ink` on `surface`/`ground`, one brand teal `primary`. `critical` red only for things that can hurt a patient or lose money. Never rely on color alone; every status has a word.
- Borders, not shadows. `shadow-overlay` only for dialogs, menus, toasts.
- Fonts via `next/font/google`: IBM Plex Sans (UI), IBM Plex Mono (MRNs, bill numbers, bed codes, times, vitals, lab values), Source Serif 4 (patient site headlines only).
- Staff app: 15px body, 4px spacing grid, top bar 52px, sidebar 208px: Home, then groups by what staff are doing (Patients, Staff and access, Hospital setup; see `shared/config/navigation.ts`), showing only modules the role can open. Labels fit on one line.
- Reuse the system's components (StaffShell, PatientBanner, DataTable, StatusPill, StatCard, Field, Button, Alert, TriageChip) and their state-to-tone mapping. Every patient screen has the sticky PatientBanner with allergies always shown.
- Icons: Lucide (`lucide-react`), 20px, always with a text label in nav. No emoji.
- Writing: plain words, buttons are verb + object, dates `21 Oct 2026`, staff times 24h `09:41`.

### Backend (backend/)
- Module layout: `<module>.routes.ts`, `<module>.controller.ts`, `<module>.service.ts`, `<module>.repository.ts`, `<module>.schemas.ts` (Zod), `events/`, `<module>.service.test.ts`, `index.ts` (public API: services only, never routes). `app.ts` imports each module's routes file directly.
- TypeScript runs natively on Node 24 (type stripping, no build step): import with `.ts` extensions, use `import type` for types, and no enums, namespaces or constructor parameter properties.
- Every route declares its access with `createRouter()` from `src/common/router.ts`: `'public'`, `'session'`, `'authenticated'` or `{ permission }`. New permissions go in `modules/auth/permissions.ts` (with default role bundles); run `npm run db:seed` to sync them.
- Controllers wrap handlers in `validate({ body, query, params }, handler)` and read `req.valid`; services take `authed(req.ctx)` as the first argument.
- Repositories take an optional `db: Db` so services can run them in `prisma.$transaction`. Changes are audited with `auditService.record(ctx, {...}, tx)` inside the same transaction; use `diffChanges` for updates.
- Human-readable IDs (MRN, bill no.) come from `settingsService.nextId(ctx, key, tx)`, inside the saving transaction.
- Schema: one file per module in `src/database/schema/<module>.prisma`, and each module lives in its own Postgres schema of the same name: `@@schema("<module>")` on every model and enum, schema listed in `schema.prisma` (decision 0024). Raw SQL names the schema (`billing.billing_bill`); `_prisma_migrations` stays in `public`. Migrations are generated by Prisma, never hand-written or edited (`docs/migrations.md`). Cross-module references are plain UUID columns, never Prisma relations.
- Reuse `src/common/`: `phone.ts` (Indian numbers; compare by last 10 digits), `field-encryption.ts` (encrypt sensitive values; `blindIndex` for exact lookups; never return or audit the clear value), `file-storage.ts` (store files by key; check type by content).
- Other modules' data: `usersService.get/names` (auth), `settingsService.getDepartment/departmentNames/getHospitalSummary` (settings), `patientsService` (patients), `staffService` (staff).
- Clinical records are never deleted: soft-delete, or mark "entered in error". Every read of a patient record is audited with `patientId`.
- Ending sessions: after revoking refresh tokens, call `forgetSessions()` (auth `session-cache.ts`) so the access tokens stop working at once.
- Layers: routes/controller -> service -> repository -> Prisma. Never skip a layer.
- Controllers: HTTP only. Input validated by the `validate` middleware with the module's Zod schemas, permission checked by middleware, then one service call. No business logic.
- Services: all business rules (e.g. "cannot discharge with unpaid bill"). Money and stock changes run in a transaction.
- Only a module's repository touches that module's tables. Use the owning module's exported service (via its `index.ts`) for other data.
- Cross-module side effects go through domain events (e.g. `LabTestOrdered` -> lab creates order, billing adds charge).
- Routes are `/api/v1/...`, paginated where they list, and documented in `openapi.yaml`.
- Errors use one shape: `{ code, message, details }`, via a global error-handling middleware.
- Shared backend pieces: `src/common/` (router, validate, errors, pagination, request context), `src/audit/`, `src/database/` (Prisma schema, migrations, seed), `src/config/` (env validated at startup). `src/jobs/` (BullMQ) comes when the first background job is needed.
- Bills store the price and tax rate they were made with; changing a service price or tax affects new bills only.
- Editable records use optimistic locking: a `version` column, `version` in the update body, `assertVersion` in the service, `versionWhere`/`bumpVersion` in the repository (`common/optimistic-lock.ts`). The frontend sends the version it loaded.
- Create requests are idempotent: every logged-in POST honours an `Idempotency-Key` header (`common/idempotency.ts`, applied by the router). Frontend create hooks pass `useIdempotencyKey().keyFor(body)` and call `reset()` on success.

### Data and security
- Every business table: UUID `id`, `created_at`, `updated_at`, `created_by`, `updated_by`, `branch_id` (and `hospital_id`).
- Each module owns its tables (prefixed by module, e.g. `pharmacy_batch`).
- Soft delete (`deleted_at`) for clinical and financial records. Never hard-delete patient data.
- Money as integer minor units (paise) or NUMERIC, never float. Times stored in UTC, shown in the hospital's time zone.
- Schema changes only through committed Prisma migrations.
- Auth: JWT access + refresh tokens. Permissions are strings like `billing.discount.approve`; roles are bundles of permissions; a user can hold several roles and gets the union of their permissions (`ctx.user.permissions`). Endpoints deny by default.
- Patient record reads and writes are written to the audit log.
- Encrypt sensitive fields (ID numbers) at rest. No secrets in code; update `.env.example` when adding config.
- Structured logs with a request ID; a health-check endpoint. Logs never contain patient data: no query strings, headers or bodies (see `common/logger.ts`). Never log a patient object or a search term.

## GitHub
- No GitHub Actions for now: Render (backend) and Vercel (frontend) deploy from Git on push to `main`, so run lint, typecheck and tests locally before pushing. If CI comes back, free features only (standard `ubuntu-latest` runners, official or free actions, `timeout-minutes` on every job).

## Commands
- Install with `npm ci` in each app (never `npm install`, which can rewrite the lockfile under personal npm settings).
- Backend (`backend/`): `npm run dev`, `npm test`, `npm run typecheck`, `npm run db:shadow` (start the Docker shadow DB, once), `npm run db:migrate -- --name x` (only creates the migration file, for review), `npm run db:deploy` (apply), `npm run db:check` (schema and migrations agree, no clashes or edits), `npm run db:seed`. API docs at http://localhost:4100/api/docs.
- Frontend (`frontend/`): `npm run dev` (http://localhost:3100), `npm run lint`, `npx tsc --noEmit`, `npm test`, `npx next build`, `npm run gen:api` (types from `openapi.yaml`).
- Backend API tests: `npm run test:api` with `API_URL`, `ADMIN_PASSWORD` set, against a test database.

## Testing
- Backend: Vitest + Supertest. Every service gets unit tests.
- Frontend: Vitest + Testing Library in jsdom (decision 0015). Tests sit next to the code (`*.test.ts(x)`); every schema, shared hook/helper, and each screen that changes stock, money or clinical data gets tests. Render with `renderWithApp` (`shared/test/render.tsx`), find by role/label, act with `user-event`, and replace the API with `vi.spyOn(<feature>Api, ...)`. Fixtures in `features/<module>/test-fixtures.ts`.
- End to end: Playwright for key flows (register -> consult -> bill, admit -> discharge).
- API tests guard the OpenAPI contract, since there are no shared types to catch a renamed field:
  - `backend/src/routes.test.ts`: every route denies without its permission and is documented.
  - `npm run test:api` (backend, needs a running API on a test database): responses validated against `openapi.yaml`, plus concurrency checks.
  - Frontend: `npm run gen:api` regenerates `shared/api/openapi.d.ts`; each feature's `contract-check.ts` fails `tsc` if its response types drift. Run it after changing `openapi.yaml`.

## Workflow
- Before starting a feature, check `docs/features.md` for its scope (v1 vs later) and build only what is asked.
- Update `backend/openapi.yaml` first, then the backend module, then `npm run gen:api` and the frontend feature.
- Run lint, typecheck, and tests before finishing.
- Keep changes inside the module you're working on unless asked otherwise.
