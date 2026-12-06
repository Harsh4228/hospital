# Database migrations

Prisma writes every migration. Nobody writes or edits migration SQL by hand (decision 0024).

## One-time setup

1. Install Docker Desktop and start it.
2. In `backend/`, run `npm run db:shadow`. This starts a throwaway Postgres on port 54329 (`hospital-shadow` in `docker-compose.yml`). Prisma uses it only as a scratch "shadow" database, to replay the migrations and compare them with the schema. It never holds real data.
3. Check that `backend/.env` has `SHADOW_DATABASE_URL=postgresql://shadow:shadow@localhost:54329/shadow` (copy it from `.env.example`).

Run `npm run db:shadow` again after a restart if the container stopped.

## Daily flow

1. Pull `main`. Edit your module's file, `backend/src/database/schema/<module>.prisma`. Every new model and enum gets `@@schema("<module>")`. A new module also adds its name to `schemas` in `schema.prisma`.
2. Create the migration: `npm run db:migrate -- --name add_x`. This only writes `src/database/migrations/<timestamp>_add_x/migration.sql`; it does not touch your database. Prisma picks the timestamp, so two people never choose the same number.
3. Read the generated SQL. Watch for dropped columns or tables, and data that would be lost.
4. Apply it with `npm run db:deploy`, then run `npm run db:check`.
5. Commit the schema file and the migration folder together.

## Rules

- Never write or edit a migration by hand. If the SQL is wrong, change the `.prisma` file, delete your unpushed folder, and run `db:migrate` again.
- Never edit, rename or delete a migration after it is pushed. Make a new one. `db:check` fails if you do.
- Pull before you create a migration.
- Merge conflict in a schema file, or someone pushed a migration first: delete your unpushed migration folder, pull, fix the `.prisma` file, and run `db:migrate` again.

`npm run db:check` fails when the schema and the migrations differ, two folders share a timestamp, or a migration already on `origin/main` was changed.

## Where each module's tables live

Each `.prisma` file is one Postgres schema with the same name, and the tables keep their module prefix:

| File | Schema | Example table |
|---|---|---|
| `auth.prisma` | `auth` | `auth.auth_user` |
| `billing.prisma` | `billing` | `billing.billing_bill` |
| `patients.prisma` | `patients` | `patients.patients_patient` |
| `audit.prisma` | `audit` | `audit.audit_log` |
| `idempotency.prisma` | `idempotency` | `idempotency.common_idempotency_key` |

The other modules follow the same pattern. Prisma's own `_prisma_migrations` table and the `pg_trgm` extension stay in `public`. Raw SQL always names the schema (`FROM billing.billing_bill`), because the tables are no longer in `public`.

## Fixing a failed migration

If `db:deploy` stops halfway, Prisma marks the migration as failed and refuses to run more.

1. See what happened: `npx prisma migrate status`.
2. Fix the database by hand so it is either fully before or fully after that migration.
3. Tell Prisma which one it is:
   - rolled back: `npx prisma migrate resolve --rolled-back <folder_name>`, then fix the schema, create a new migration, and deploy again
   - completed by hand: `npx prisma migrate resolve --applied <folder_name>`
4. Run `npm run db:deploy` and `npm run db:check`.
