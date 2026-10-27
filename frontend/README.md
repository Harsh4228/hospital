# Hospital web app

The staff web app for Hospital, built with Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query and React Hook Form + Zod. It follows the Hospital design system ([../docs/design-system/](../docs/design-system/)).

- How it works: [../docs/architecture.md](../docs/architecture.md#web-app-structure)
- Rules for new code: [../CLAUDE.md](../CLAUDE.md)
- This Next.js version differs from older guides: read [AGENTS.md](AGENTS.md) and the docs in `node_modules/next/dist/docs/` before relying on memory.

## Run it

The API must be running (see [../backend/README.md](../backend/README.md)).

```bash
npm install
npm run dev     # http://localhost:3100
```

The app forwards every `/api/*` request to the API at `API_URL` (default `http://localhost:4100`). To change it, copy `.env.example` to `.env.local`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint, including the feature-boundary rules |
| `npx tsc --noEmit` | Type check |

## Folder structure

```
frontend/
├── app/                         Routes only
│   ├── layout.tsx               Fonts, theme, TanStack Query provider
│   ├── globals.css              Design tokens (light and night-shift themes)
│   ├── (auth)/                  /login, /change-password
│   └── (dashboard)/             Staff screens: session check + StaffShell layout
│       ├── page.tsx             Home
│       ├── patients/            /patients, /patients/new, /patients/[id], /patients/[id]/card
│       ├── staff/               /staff, /staff/[id]
│       ├── account/             /account (My account)
│       └── settings/...         Hospital profile, departments, services, taxes,
│                                ID formats, users (+ /settings/users/[id]), roles, audit log
├── features/
│   ├── auth/                    Login, session, idle logout, users, roles
│   ├── settings/                Hospital profile and master data
│   ├── audit/                   Audit log viewer
│   ├── patients/                Search, registration, profile, vitals, documents, patient card
│   └── staff/                   Staff list, profiles, fees, schedule, leave
├── shared/
│   ├── components/              Design-system components and the staff layout
│   ├── hooks/                   usePermission, useDebouncedValue
│   ├── lib/                     api-client, format, forms, session-context, theme
│   └── config/navigation.ts     Sidebar links and the permission each needs
├── providers/                   TanStack Query client
├── proxy.ts                     Sends logged-out visitors to /login
└── next.config.ts               /api/* rewrite, Cache Components
```

## Adding a feature

Using `patients` as the example:

1. Types in `features/patients/types.ts`, matching `backend/openapi.yaml`.
2. API calls in `features/patients/api/patients-api.ts`, using `apiRequest` from `@/shared/lib/api-client`.
3. TanStack Query hooks in `features/patients/hooks/`. Components get server data only through these hooks.
4. Form schemas in `features/patients/schemas/`, used with React Hook Form and `zodResolver`.
5. Components in `features/patients/components/`, built from `shared/components`.
6. Export what pages need from `features/patients/index.ts`.
7. A thin page in `app/(dashboard)/patients/page.tsx`, wrapped in `<RequirePermission permission="patients.read">`.
8. A sidebar link in `shared/config/navigation.ts`, with its permission.
9. Check: `npm run lint`, `npx tsc --noEmit`, `npx next build`.

## Conventions

- **Boundaries**, enforced by ESLint: import a feature only as `@/features/<name>`; `shared/` never imports from `features/`.
- **Styling**: token classes only (`bg-surface`, `text-ink`, `text-ink-muted`, `border-border`, `bg-primary`, `text-critical` ...). No raw hex colours, so the night-shift theme keeps working.
- **Status**: `StatusPill` with the design system's tones (info = planned, primary = in progress, warning = needs attention, success = done, critical = failed or urgent, neutral = inactive). Always a word, never colour alone.
- **Numbers**: MRNs, bill numbers, times, money and clinical values use `font-mono`. Money comes from the API in paise; show it with `formatMoney` and parse input with `parseMoneyToMinor`.
- **Dates**: `formatDate` / `formatDateTime` with the hospital's time zone from `useSessionInfo()`. Format: `21 Oct 2026 09:41`.
- **Forms**: errors appear under each field. `applyApiErrors` puts the API's field errors in the right place.
- **Lists**: always server-paginated and searched (`Pagination`, `SearchInput`, `useDebouncedValue`).
- **Cache Components** is on: do not read `window`, `localStorage` or search params during render. Use `useSyncExternalStore` or an effect.
- **Patient screens**: start with `PatientBanner` (`shared/components/patient-banner.tsx`); it is sticky and always shows the allergy state.
- **Pages that combine features** pass one feature's component into another's slot, as `app/(dashboard)/settings/users/[id]/page.tsx` does with `linkedStaff` and `activity`. Features never import each other's components to build a page.
- **Dynamic routes** (`[id]`): read `params` in an async component inside `<Suspense>`, as in `app/(dashboard)/patients/[id]/page.tsx`.
- **Writing**: plain words; buttons are a verb plus an object ("Add department"); errors say what to do next.

## Package versions

TypeScript stays on 5.x and ESLint on 9.x until Next.js's lint setup supports newer versions. **Never run `npm audit fix --force` here**: it downgrades `eslint-config-next` to 14.x and breaks `npm install`. The reasons, and how to undo it, are in [docs/decisions/0006](../docs/decisions/0006-frontend-tooling-versions.md).
