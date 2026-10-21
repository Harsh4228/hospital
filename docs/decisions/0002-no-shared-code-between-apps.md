# 0002. No shared code between the web app and the API

Date: 2026-10-21 · Status: Accepted

## Context

A common setup is a monorepo with a shared package of types and Zod schemas used by both apps. It catches a renamed field at compile time, but couples the two apps' builds, versions and release timing.

## Decision

- `frontend/` and `backend/` are fully independent: separate `package.json`, dependencies and types. There are no workspaces and no shared package. Either could move to its own repository.
- The API contract is `backend/openapi.yaml`. The web app's `features/<module>/types.ts` files are written to match it.
- Each side validates its own data with its own Zod schemas. The API never trusts the web app's checks.

## Consequences

- No shared build step or package version to keep in sync.
- A renamed or removed API field does not cause a compile error in the web app. The defences are: update `openapi.yaml` first, API tests on response shapes, and (later) end-to-end tests.
- Some validation rules exist twice, for example the password policy. They must be changed together.
