# 0014. One database, many hospitals: every row belongs to a hospital

Date: 2026-10-30 · Status: Accepted

## Context

Hospital starts with one client, but the product owner wants to sell it as a service (SaaS) to other hospitals later. The cheapest time to make data separable is now, while there is one client: retrofitting a tenant column onto tables full of live patient data is slow and risky.

The options:

1. **A database per hospital.** The strongest separation, but every migration, backup and report runs N times, and a small hospital pays for a whole database.
2. **A schema per hospital** in one database. Similar costs to option 1, and Prisma handles many schemas poorly.
3. **One database, a tenant column on every row**, scoped in every query. The common SaaS pattern; cheap to run; separation depends on discipline, which the database can later enforce.

## Decision

Option 3, with the **hospital as the tenant** and the **branch as a site within it**:

- Every business table has `hospital_id` and `branch_id` (CLAUDE.md), including child rows such as purchase and indent lines, so any row can be traced to its tenant without a join. Tables that are listed and filtered by tenant have an index starting with `hospital_id` or `branch_id`.
- The tenant comes only from the logged-in user (`ctx.user.hospitalId`, `ctx.user.branchId`), never from the request body or URL. Every repository query is scoped by it; records are found with `findFirst({ where: { id, branchId } })`, never by id alone.
- Human-readable numbers (MRN, GRN, IND, ADJ ...) are unique per branch, not globally, so each hospital's numbering starts at its own 1.
- The public website shows the hospital named by `PUBLIC_HOSPITAL_ID`, or the only hospital while there is one.
- Reference data that every hospital needs (the permission catalogue) stays global; anything a hospital can edit is per-tenant.

## When the second hospital signs up

- Switch on PostgreSQL row-level security on every tenant table (`USING (hospital_id = current_setting('app.hospital_id')::uuid)`), set per transaction from `ctx.user.hospitalId`, so a missed filter returns nothing instead of another hospital's data.
- Resolve the public site's hospital from the request's domain instead of `PUBLIC_HOSPITAL_ID`.
- Add a platform-admin role outside any hospital for onboarding and support.

## Consequences

- Adding a hospital is a row, not a deployment.
- Every new table and query must carry the tenant; code review and the module rules check it until row-level security makes it a database guarantee.
- A hospital that later needs its own database (a regulator, a very large client) can be moved out by copying its rows, because every row says whose it is.
