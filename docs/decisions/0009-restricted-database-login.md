# 0009. The API runs as a restricted database login

Date: 2026-10-23 · Status: Accepted

## Context

The API connected as the database owner. Anyone who got its connection string (a leaked `.env`, an SQL injection, a compromised server) could change the schema, or quietly edit or delete audit rows, which is the record a hospital relies on after an incident.

## Decision

- The API connects as `hospital_app` (`DATABASE_URL`). `npm run db:app-role` creates it and grants:
  - read, insert, update and delete on rows
  - on `audit_log`, only read and insert
  - no schema changes, and no access to `_prisma_migrations`
- Migrations and `db:app-role` run as the owner (`MIGRATION_DATABASE_URL`). Default privileges grant new tables to `hospital_app` automatically.
- Independently of logins, a trigger (`20261023120000_audit_log_append_only`) rejects UPDATE, DELETE and TRUNCATE on `audit_log`, even for the owner. The future monthly archiving job switches it off for its own transaction only, with `SET LOCAL hospita.audit_archive = 'on'`.

## Consequences

- Deployments need two connection strings and one extra command after the first `db:deploy`.
- A bug or attacker inside the API can still read and write ordinary rows; this limits the damage, it does not remove it.
- Fixing a wrong audit row is impossible by design. Corrections are new rows.
