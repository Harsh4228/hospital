# 0015. Frontend tests: Vitest, Testing Library and jsdom

Date: 2026-10-30 · Status: Accepted

## Context

Until now the frontend was checked only by lint, `tsc` (including each feature's `contract-check.ts`) and `next build`. Those catch wrong types and broken imports, not wrong behaviour: a form schema that turns "30" into the wrong number, a dialog that sends the wrong body, a list that forgets to go back to page 1. Stock changes and money are the places where a silent mistake costs the hospital, so they need tests that run on every change.

The options:

1. **Playwright only.** Tests the real app end to end, but needs the API, a database and a browser; slow, so it suits a few key flows (CLAUDE.md), not every form rule.
2. **Jest.** Works, but needs its own TypeScript and ESM setup alongside Next.js, and the backend already uses Vitest.
3. **Vitest with Testing Library in jsdom.** Same runner and assertion style as the backend, reads TypeScript and ESM as they are, and fast enough to run in CI on every push.

## Decision

Option 3. `frontend/vitest.config.mts` runs `*.test.ts(x)` files under `app/`, `features/`, `providers/` and `shared/` in jsdom, with `@vitejs/plugin-react` and the `@/` alias.

- Tests sit next to the code they test (`format.test.ts` beside `format.ts`).
- Components are tested the way staff use them: find by role and label (Testing Library), act with `user-event`, and check what is shown or what the API was asked. The API is replaced with `vi.spyOn(<feature>Api, "...")`, never with a mock server: the contract is guarded separately (`contract-check.ts`, `npm run test:api`).
- `shared/test/render.tsx` (`renderWithApp`) wraps a component in a fresh query cache and a logged-in session with only the permissions the test names.
- `vitest.setup.ts` fills the gaps in jsdom: a router mock for `next/navigation`, `matchMedia` reporting reduced motion (so every animation is off), `<dialog>` `showModal`/`close`, and a pass-through `useMinimumLoading` so tests do not wait 1.5 s for loaders.
- Versions match the backend's Vitest (5.x) and are releases at least two weeks old. CI runs `npm test` in the frontend job, after `tsc`.

## Consequences

- What must be tested: schemas (every rule and transform to the API body), shared hooks and helpers, and for each feature the screens that change stock, money or clinical data.
- jsdom has no layout: tests do not check sizes, scrolling or CSS. Those stay with review and Playwright.
- `useMinimumLoading` is replaced in all tests; its own test imports the real hook with `vi.importActual`.
- About 80 dev packages are added to the frontend; none ship to the browser.
