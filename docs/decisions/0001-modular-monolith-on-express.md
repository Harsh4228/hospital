# 0001. A modular monolith on Express

Date: 2026-10-21 · Status: Accepted

## Context

Hospital has about 15 modules (patients, OPD, billing, pharmacy, ...) built by one small team. Billing and stock need strong transactions across tables. Some modules, such as pharmacy or billing, may one day need to scale or deploy on their own.

## Decision

- One Express API process and one PostgreSQL database, split into modules under `backend/src/modules/<module>`.
- Each module has the same layers: routes, controller, service, repository. A module's tables are touched only by its own repository; other modules call its service through its `index.ts`.
- Express rather than NestJS: it is small, well known, and the structure is ours to define. The structure NestJS would give us (modules, guards, validation pipes) is covered by a few small helpers in `src/common/`.

## Consequences

- One deploy and one database are simple to run and make cross-module transactions easy.
- Module boundaries depend on discipline and review, not on the network. Breaking them (a query on another module's table) would make a later split harder.
- If a module needs to become a service, its folder, tables and public service interface are already separate.
