# 0004. The API runs TypeScript directly on Node 24

Date: 2026-10-21 · Status: Accepted

## Context

Node 24 can run `.ts` files directly by removing the type annotations ("type stripping"). Prisma 7 generates its client as plain TypeScript that works this way.

## Decision

- `npm run dev` is `node --watch src/server.ts`, and `npm start` is `node src/server.ts`. There is no compile step and no `dist/` folder.
- `tsc` only checks types (`npm run typecheck`).
- Code must stay within what type stripping supports:
  - import local files with their `.ts` extension
  - use `import type` for type-only imports (`verbatimModuleSyntax` enforces this)
  - no `enum`, `namespace` or constructor parameter properties (`erasableSyntaxOnly` enforces this); use `as const` objects instead

## Consequences

- Fewer tools and faster restarts; the code that runs is the code in the repository.
- Production also runs the `.ts` files, so Node 24 or newer is required everywhere.
- Some TypeScript features are unavailable. The compiler rejects them, so nobody finds out at runtime.
