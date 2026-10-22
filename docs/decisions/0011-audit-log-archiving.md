# 0011. Audit log: one table now, monthly archiving later

Date: 2026-10-23 · Status: Accepted

## Context

Every patient read and every change writes an `audit_log` row, so the table grows fastest of all: a busy hospital can add tens of thousands of rows a day. Indian medical-record guidance points to keeping records for years, so the log cannot simply be trimmed. Options considered: partitioning the table by month now, a hash chain so tampering is detectable, or keeping one table and archiving old months.

## Decision

- **Now:** one `audit_log` table with indexes on time, entity, user and patient. It is append-only: a trigger rejects UPDATE, DELETE and TRUNCATE, and the API's login has no such rights ([decision 0009](0009-restricted-database-login.md)).
- **No partitioning and no hash chain yet.** At one hospital the table stays fast for a long time, and both add work to every query and migration. The append-only trigger and the restricted login already stop quiet edits from the application.
- **Monthly archiving, planned for when it is needed** (well before the table slows down, at roughly 50 million rows):
  1. A monthly job (BullMQ, once `src/jobs/` exists) exports one month older than the online window (for example 24 months) to compressed files in object storage in India, with a checksum per file.
  2. It verifies the export (row count and checksum), records it in an archive index table, then deletes that month from `audit_log` in one transaction with `SET LOCAL hospita.audit_archive = 'on'`, the only way past the trigger.
  3. Archived months stay searchable by restoring a file into a separate table on request; the audit screen says which months are archived.
  4. Archive files use object-lock (write once) storage, so they cannot be edited either.

## Consequences

- Nothing to build until the table is large; the trigger already has the switch the archiving job needs.
- Old audit entries are slower to search once archived. That is acceptable for entries years old.
- If tamper evidence beyond the database is required (for example by an auditor), a hash chain or signed monthly digests can be added on top without changing this plan.
