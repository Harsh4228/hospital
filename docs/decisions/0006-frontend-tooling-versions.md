# 0006. Frontend stays on TypeScript 5 and ESLint 9 for now

Date: 2026-10-22 · Status: Accepted

## Context

TypeScript 7 and ESLint 10 are out, but Next.js 16.4's lint setup (`eslint-config-next`) does not support them yet:

- typescript-eslint stops with "typescript-eslint does not support TS 7.0".
- The React, import and accessibility lint plugins inside `eslint-config-next` do not support ESLint 10.

`npm audit` reports 5 high-severity issues in `braces`, used inside `@next/eslint-plugin-next`. No fixed `braces` exists yet. `npm audit fix --force` "fixes" it by downgrading `eslint-config-next` to 14.2.35, which needs ESLint 8 and breaks `npm install`.

## Decision

- Frontend: TypeScript `^5.9`, ESLint `^9`, `eslint-config-next` matching the `next` version (16.4.2).
- `@hookform/resolvers` stays on `^5.9`: 6.0.0 does not install (its optional dependencies need two major versions of `effect`).
- `@types/node` follows the Node version in use (24), not the newest types.
- Never run `npm audit fix --force` in `frontend/`. If it was run: `npm install -D eslint-config-next@16.4.2`.
- The backend can use TypeScript 7, because it does not use typescript-eslint.

## Consequences

- `npm install` shows the `braces` warning until Next.js ships a lint plugin without it. It only affects linting on a developer's machine, not the app.
- Revisit when `eslint-config-next` supports TypeScript 7 and ESLint 10.

## Update (2026-11-22)

`npm audit` in `frontend/` is clean. The `braces` issue is gone with the Next.js 16.4.6 lint plugin, and `npm audit fix` (without `--force`) cleared a moderate `minimatch` issue by moving typescript-eslint from 8.72 to 8.73, which still supports TypeScript 5 and ESLint 9. Plain `npm audit fix` is fine when it only bumps within the same major; check the diff before committing.
