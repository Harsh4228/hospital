# Hospital web app

The staff web app and public website for Hospital, built with Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query, React Hook Form + Zod, Framer Motion and GSAP. It follows the Hospital design system ([../docs/design-system/](../docs/design-system/)).

- **How the system fits together:** [../docs/architecture.md](../docs/architecture.md#web-app-structure)
- **Rules for new code:** [../CLAUDE.md](../CLAUDE.md) (short, binding) and [../docs/decisions/](../docs/decisions/) (why)
- **Shared components and where to change what:** [shared/components/README.md](shared/components/README.md)
- **This Next.js version differs from older guides:** read [AGENTS.md](AGENTS.md) and the docs in `node_modules/next/dist/docs/` before relying on memory.

## Contents

- [Run it](#run-it) · [Scripts](#scripts) · [Folder structure](#folder-structure) · [Routes](#routes)
- [How data flows](#how-data-flows) · [Worked example: a list page with a form](#worked-example-a-list-page-with-a-form)
- [Adding a feature](#adding-a-feature) · [Recipes](#recipes) · [Conventions](#conventions)
- [Checks before you finish](#checks-before-you-finish) · [Debugging](#debugging) · [Common mistakes](#common-mistakes) · [Package versions](#package-versions)

## Run it

The API must be running (see [../backend/README.md](../backend/README.md)).

```bash
npm ci          # exact versions from package-lock.json (not npm install)
npm run dev     # http://localhost:3100
```

The app forwards every `/api/*` request to the API at `API_URL` (default `http://localhost:4100`), so the browser only ever talks to this app and the API's httpOnly cookies stay same-origin. To change the address, copy `.env.example` to `.env.local`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3100 (files in `.next/dev`, so a production build can run beside it) |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint, including the feature-boundary rules |
| `npm test` | Vitest: schemas, hooks and components in jsdom (`npm run test:watch` while working) |
| `npx tsc --noEmit` | Type check (run `npx next typegen` first if route types are stale) |
| `npm run test:e2e` | Playwright end-to-end flows in `e2e/`, against a running app on a test database (see below) |
| `npm run screenshots` | Capture verified Playwright screenshots (`scripts/screenshots.mjs`) into `public/docs/screenshots/` after details finish loading |
| `npm run gen:api` | Regenerate `shared/api/openapi.d.ts` from `backend/openapi.yaml`; each feature's `contract-check.ts` then fails `tsc` if its types drifted |

## Folder structure

```
frontend/
├── app/                         Routes only: thin pages that render a feature
│   ├── layout.tsx               Fonts, theme, motion and TanStack Query providers, toasts
│   ├── not-found.tsx            "Page not found" (NotFoundView)
│   ├── globals.css              Design tokens (light and night-shift themes), shared keyframes
│   ├── (public)/page.tsx        / : the public website (PublicHomePage, settings feature)
│   ├── (public)/guide/          /guide : interactive system guide & module walkthrough (guide feature; /docs redirects here)
│   ├── (public)/my/[token]/     /my/<token>: a patient's own bills and appointments from a shared link (portal)
│   ├── (auth)/                  /login, /change-password
│   └── (dashboard)/             Staff screens: session check + StaffShell layout
│       ├── dashboard/           /dashboard: staff home (welcome, live counts, recent patients, Go to)
│       ├── patients/            /patients, /patients/new, /patients/[id] (tabs from appointments, billing, portal), /patients/[id]/card
│       ├── appointments/        /appointments (the day's queue), /appointments/new
│       ├── billing/             /billing, /billing/new, /billing/[id], /billing/payments (receipts, daily collection)
│       ├── staff/               /staff, /staff/[id]
│       ├── inventory/           /inventory (overview), items (+ [id]), batches, locations, indents (+ [id]), purchases (+ new, [id]), suppliers
│       ├── account/             /account (My account)
│       └── settings/...         Hospital profile, departments, services, taxes,
│                                ID formats, users (+ /settings/users/[id]), roles, audit log
├── features/<module>/           One folder per hospital module (same name as the backend module)
│   ├── api/                     Calls to the API, through apiRequest
│   ├── hooks/                   TanStack Query hooks: the only way components get server data
│   ├── schemas/                 Zod schemas for forms
│   ├── components/              The module's screens and dialogs
│   ├── types.ts                 Response types, matching openapi.yaml
│   ├── contract-check.ts        Fails tsc when types.ts drifts from the contract
│   └── index.ts                 The only file other code may import
├── shared/                      Used by several features, owned by none (cannot import features)
│   ├── api/                     Generated OpenAPI types and the contract-check helpers
│   ├── components/              Design-system components, the staff layout, DataTable, HealingLoader,
│   │                            skeletons, toasts (catalogue: shared/components/README.md)
│   ├── hooks/                   usePermission, useDebouncedValue, useListState, useIdempotencyKey, useMinimumLoading
│   ├── lib/                     api-client, format, forms, session-context, theme, theme-transition, toast,
│   │                            motion (shared timing), gsap (GSAP with its plugins registered)
│   └── config/navigation.ts     Sidebar links, their groups, permissions and descriptions
├── providers/                   TanStack Query client, MotionProvider (reduced motion for Framer Motion)
├── scripts/screenshots.mjs      Playwright runner that waits for details to load before capturing screenshots
├── public/docs/screenshots/     Captured PNG screenshots served by /guide
├── proxy.ts                     Public paths (/, /login, /guide, /docs, /my/*); everything else needs a session
└── next.config.ts               /api/* rewrite, Cache Components
```

Features today (38 modules + `guide`): `accounts`, `ai`, `ambulance`, `appointments`, `assets`, `audit`, `auth`, `beds`, `billing`, `bloodbank`, `crm`, `cssd`, `diet`, `emergency`, `emr`, `frontdesk`, `guide`, `housekeeping`, `hr`, `icu`, `insurance`, `inventory`, `ipd`, `lab`, `mis`, `mortuary`, `notifications`, `nursing`, `opd`, `ot`, `patients`, `pharmacy`, `portal`, `quality`, `radiology`, `reports`, `settings`, `specialty`, `staff`, `sysadmin`.

## Routes

| Path | Who | What |
| --- | --- | --- |
| `/` | Everyone | Public website: hospital details, emergency number, departments, directions, staff login |
| `/guide`, `/docs` | Everyone | Interactive documentation: workflows, all 39 modules, 23 roles, safety controls and captured screenshots |
| `/login`, `/change-password` | Visitors / staff with a temporary password | Logging in |
| `/dashboard` | Staff | Staff home; where login lands |
| `/patients`, `/emr`, `/appointments`, `/opd`, `/frontdesk`, `/emergency`, `/ipd`, `/beds`, `/nursing/*`, `/icu`, `/ot`, `/cssd`, `/diet/*`, `/specialty`, `/lab`, `/radiology`, `/bloodbank`, `/pharmacy`, `/inventory`, `/assets`, `/billing`, `/insurance`, `/accounts`, `/hr/*`, `/housekeeping`, `/ambulance`, `/mortuary`, `/crm`, `/quality`, `/reports`, `/mis`, `/ai`, `/staff`, `/settings/*`, `/sysadmin`, `/account` | Staff, by permission | The modules |
| `/queue-display` | Front desk | Waiting-room TV token screen (no clinical detail) |
| anything else | Staff | "Page not found" (visitors without a session go to `/login` first) |

`proxy.ts` only reads a hint cookie to redirect early; the API checks the real tokens on every call.

## How data flows

```
page.tsx (app/)                    thin: RequirePermission + one feature component
  └── feature component            UI; reads data only through hooks
        └── useXxx() hook          TanStack Query: cache, loading, refetch, invalidation
              └── xxxApi.call()    features/<module>/api: apiRequest('/settings/departments', ...)
                    └── apiRequest shared/lib/api-client: /api/v1/*, refreshes an expired session once,
                                   throws ApiError { status, code, message, details }
```

Mutations invalidate the queries they change (for example `settingsKeys.departments`), so lists refresh by themselves. Errors are `ApiError`; `applyApiErrors` maps its field errors onto the form.

## Worked example: a list page with a form

The Departments page, as it is in the code today.

**API call** (`features/settings/api/settings-api.ts`):

```ts
listDepartments: (query: DepartmentsQuery) => apiRequest<Page<Department>>("/settings/departments", { query: { ...query } }),
```

**Hook** (`features/settings/hooks/use-settings.ts`): creates are idempotent, edits send the version they loaded.

```ts
export function useSaveDepartment() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: DepartmentBody; version?: number }) =>
      id ? settingsApi.updateDepartment(id, { ...body, version: version! }) : settingsApi.createDepartment(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: settingsKeys.departments });
    },
  });
}
```

**List page** (`features/settings/components/departments-page.tsx`): `useListState` holds page, search, filters and sort; `DataTable` does the rest through props.

```tsx
const list = useListState({ filters: { kind: "" } });
const departments = useDepartments({ ...list.query, kind: (list.filters.kind as DepartmentKind) || undefined });

<DataTable
  caption="Departments"
  columns={columns}                       // { key, header, cell, sortKey? }
  rows={departments.data?.data}
  rowKey={(d) => d.id}
  loading={departments.isPending}
  busy={departments.isPlaceholderData}
  error={departments.error?.message}
  sort={list.sort}
  onSortChange={list.setSort}
  pagination={departments.data && { ...departments.data.meta, onPageChange: list.setPage }}
  actions={(d) => <Button variant="ghost" size="sm" onClick={() => setEditing(d)}>Edit</Button>}
  toolbar={<SearchInput label="Search departments" placeholder="Search by name or code" value={list.search} onChange={list.setSearch} />}
/>
```

**Form** (the dialog in the same file): React Hook Form + the Zod schema in `schemas/`, API errors mapped onto the fields, a toast on success.

```tsx
const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(departmentSchema), values: ... });
const onSubmit = handleSubmit((body) =>
  save.mutate(
    { id: department?.id, body, version: department?.version },
    {
      onSuccess: () => { onClose(); toast(department ? "Department saved" : "Department added"); },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "kind"])),
    },
  ),
);
```

**Page** (`app/(dashboard)/settings/departments/page.tsx`): permission gate and one component, nothing else.

## Adding a feature

Using `patients` as the example (the backend endpoints and `openapi.yaml` come first):

1. `npm run gen:api`, then types in `features/patients/types.ts`, matching the contract, and a line in `contract-check.ts`.
2. API calls in `features/patients/api/patients-api.ts`, using `apiRequest` from `@/shared/lib/api-client`.
3. TanStack Query hooks in `features/patients/hooks/`, with query keys that mutations can invalidate.
4. Form schemas in `features/patients/schemas/`, used with React Hook Form and `zodResolver`.
5. Components in `features/patients/components/`, built from `shared/components`. A list page is `useListState` + `DataTable`; loading states use the skeletons; saves end with `toast(...)`.
6. Export what pages need from `features/patients/index.ts`.
7. A thin page in `app/(dashboard)/patients/page.tsx`, wrapped in `<RequirePermission permission="patients.read">`.
8. A sidebar link in `shared/config/navigation.ts`, in the group it belongs to, with its permission and a one-line `description` (shown on the staff home).
9. Tests next to the code: `schemas/*.test.ts` for every rule and transform, and `components/*.test.tsx` for screens that change stock, money or clinical data. Render with `renderWithApp` from `@/shared/test/render` (query cache + session with the permissions you list), replace the API with `vi.spyOn(patientsApi, "...")`, and keep fixtures in `features/patients/test-fixtures.ts`. See `features/inventory` for examples ([decision 0015](../docs/decisions/0015-frontend-tests-with-vitest.md)).
10. Run the [checks](#checks-before-you-finish).

## Recipes

| I want to... | Do this |
| --- | --- |
| Hide a button the user cannot use | `const canEdit = usePermission("patients.update")` (the API still enforces it) |
| Gate a whole page | `<RequirePermission permission="...">` in `app/`; `fallback={null}` hides a section silently |
| Show a detail page loading | `const showLoading = useMinimumLoading(q.isPending); if (showLoading \|\| q.isPending) return <PageSkeleton />` |
| Confirm a save | `toast("Vitals saved")` from `shared/lib/toast.ts` |
| Format money, dates, phones, ages | `formatMoney`, `formatDateTime(iso, hospital.timezone)`, `formatPhone`, `formatAge` from `shared/lib/format.ts` |
| Read the time zone, user, permissions | `useSessionInfo()` from `shared/lib/session-context.tsx` |
| Combine two features on one page | Pass one feature's component into the other's slot from `app/` (see `settings/users/[id]/page.tsx`) |
| Animate something | Framer Motion (`motion/react`) with timing from `shared/lib/motion.ts`; a sequence: GSAP from `shared/lib/gsap.ts` |
| Read `window`, `localStorage` or the URL | In an effect or `useSyncExternalStore`, never during render (Cache Components) |

## Conventions

- **Boundaries**, enforced by ESLint: import a feature only as `@/features/<name>`; `shared/` never imports from `features/`.
- **Styling**: token classes only (`bg-surface`, `text-ink`, `text-ink-muted`, `border-border`, `bg-primary`, `text-critical` ...). No raw hex colours, so the night-shift theme keeps working.
- **Status**: `StatusPill` with the design system's tones (info = planned, primary = in progress, warning = needs attention, success = done, critical = failed or urgent, neutral = inactive). Always a word, never colour alone.
- **Numbers**: MRNs, bill numbers, times, money and clinical values use `font-mono`. Money comes from the API in paise; show it with `formatMoney` and parse input with `parseMoneyToMinor`.
- **Dates**: `formatDate` / `formatDateTime` with the hospital's time zone from `useSessionInfo()`. Format: `21 Oct 2026 09:41`.
- **Forms**: errors appear under each field. `applyApiErrors` puts the API's field errors in the right place.
- **Feedback after an action**: a short success (saved, uploaded, added) calls `toast(...)`. Use a success `Alert` instead when the change has effects staff should know about elsewhere. Errors stay inline as an `Alert` next to the form, never in a toast.
- **Lists**: always server-paginated, searched and sorted. A list page is `useListState` + `DataTable` with props for everything (toolbar, sort, actions, rowHref, pagination, loading, busy, error); see the example at the top of `shared/components/data-table.tsx`. A sortable column names the API's sort key (`sortKey`); the API accepts `?sort=name` / `?sort=-name` for the columns its list allows.
- **Loading**: never the bare word "Loading". Detail pages show `PageSkeleton` (`variant="patient"` on patient screens), sections under a visible header `ContentSkeleton`, lists `SkeletonList`, tables their placeholder rows. These carry `HealingLoader`, Hospital's own loading animation. Loaders stay at least 0.5 s once shown (`IN_PAGE_LOADER_MIN_MS`; the app-start loader 1.5 s, `LOADER_MIN_MS`); cached data never shows one.
- **Motion**: Framer Motion for component motion, GSAP for timelines ([decision 0013](../docs/decisions/0013-motion-and-gsap-for-animation.md)). Use the timing in `shared/lib/motion.ts`, import GSAP from `shared/lib/gsap.ts`, keep routine motion under half a second, never let both libraries move the same element, and check `prefersReducedMotion()` before any GSAP animation.
- **SCSS**: only a `.module.scss` next to a component with complex animation, such as `HealingLoader` ([decision 0012](../docs/decisions/0012-scss-modules-for-animated-components.md)). Everything else is Tailwind.
- **Cache Components** is on: do not read `window`, `localStorage` or search params during render. Use `useSyncExternalStore` or an effect.
- **Patient screens**: start with `PatientBanner` (`shared/components/patient-banner.tsx`); it is sticky and always shows the allergy state.
- **Dynamic routes** (`[id]`): read `params` in an async component inside `<Suspense>`, as in `app/(dashboard)/patients/[id]/page.tsx`.
- **Writing**: plain words; buttons are a verb plus an object ("Add department"); errors say what to do next.

## Checks before you finish

```bash
npm run lint          # boundaries, hooks rules, accessibility
npx tsc --noEmit      # types, including every feature's contract-check against openapi.yaml
npm test              # Vitest: schemas, hooks, components
npx next build        # catches server/client and Cache Components mistakes the dev server forgives
```

## End-to-end tests

Playwright (`@playwright/test`, pinned in `package.json`) drives a real browser through key flows in `e2e/`; `e2e/admit-to-discharge.spec.ts` admits with a deposit, signs the summary, checks the unpaid discharge is refused, takes the payment, discharges and checks the bed goes to cleaning. Vitest skips `e2e/`.

Run it only against a throwaway test database, never the dev database: each run registers a patient and admits, bills and discharges them.

1. Set up the test database and API as for the backend API tests (`backend/README.md`, Tests), and start this app pointing at that API.
2. On that database, have a login with IPD, billing and patient permissions (the seeded admin, after its first password change), an active doctor with a login, and a free bed whose bed type has a room tariff above ₹1.
3. Install a browser once: `npx playwright install chromium`.
4. Run:

```bash
E2E_BASE_URL=http://localhost:3100 E2E_EMAIL=admin@example.com E2E_PASSWORD=... npm run test:e2e
```

Without the three variables the test is skipped. Failures keep a trace and screenshot in `test-results/` (`npx playwright show-trace <file>`).

## Documentation screenshots (`npm run screenshots`)

[`scripts/screenshots.mjs`](scripts/screenshots.mjs) uses Playwright to capture verified, compact WebP screenshots across the public site, all staff modules, populated detail screens, and night-shift theme views into `public/docs/screenshots/` (served directly on `/guide`).

Before taking each screenshot, `waitForDetailsLoaded` verifies:
- Zero in-flight `/api/*` requests (`networkidle` + request tracker)
- Web fonts (`document.fonts.ready`) and visible images finished loading
- No `[aria-busy="true"]`, `.animate-pulse` skeletons, or `HealingLoader` status nodes remain

```bash
# With backend (:4100) and frontend (:3100) running:
SCREENSHOT_EMAIL=admin@example.com SCREENSHOT_PASSWORD=... npm run screenshots
npm run screenshots -- --theme=both         # light + night-shift captures
npm run screenshots -- --only=01,18b,53b    # capture specific screens
npm run screenshots -- --format=png         # save lossless PNG instead of WebP
```

## Debugging

| Symptom | Likely cause |
| --- | --- |
| Every page redirects to `/login` | No session cookie: log in again (the session lasts at most 12 hours) |
| "Hospital could not load" on every screen | The API is down or cannot reach its database: check the API's log |
| `tsc` errors in `.next/types/...` after moving a page | Stale route types: `npx next typegen` |
| `tsc` errors in a `contract-check.ts` | `types.ts` no longer matches `openapi.yaml`: update the types (after `npm run gen:api`) |
| A hydration warning | Something read `window`, the date or the URL during render; move it into an effect |
| Animations do not run | The system's "reduce motion" setting is on; that is intended |
| `npm ci` fails with "file in use" on Windows | Stop `npm run dev` first; it keeps files in `node_modules` open |

## Common mistakes

- Fetching in a component with `fetch` or `apiRequest`: always go through a feature hook.
- Importing `@/features/x/components/...`: import from `@/features/x` only.
- Raw hex colours or new font sizes: use the tokens in `globals.css`.
- Forgetting `invalidateQueries` after a mutation: the list will show old data.
- GSAP and Framer Motion animating the same element: give each its own wrapper.
- Letting React update text that GSAP SplitText has split: key the element by its text (see `HomeHero`).

## Package versions

TypeScript stays on 5.x and ESLint on 9.x until Next.js's lint setup supports newer versions. **Never run `npm audit fix --force` here**: it downgrades `eslint-config-next` to 14.x and breaks installs. The reasons, and how to undo it, are in [decision 0006](../docs/decisions/0006-frontend-tooling-versions.md). New packages are pinned to releases at least two weeks old.
