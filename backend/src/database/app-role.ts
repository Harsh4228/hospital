// Creates (or updates) the restricted database login the API runs as, and grants it what it
// needs: read and write rows, no schema changes, and no UPDATE, DELETE or TRUNCATE on the audit
// log. Run as the database owner after `db:deploy`: `npm run db:app-role`.
//
//   MIGRATION_DATABASE_URL  the owner (falls back to DATABASE_URL)
//   APP_DB_ROLE             login name, default hospital_app
//   APP_DB_PASSWORD         its password (at least 16 characters)
//
// Then point DATABASE_URL at that login. Tables added by later migrations are granted
// automatically (default privileges), as long as migrations run as the same owner.
import 'dotenv/config';
import pg from 'pg';

const ownerUrl = process.env['MIGRATION_DATABASE_URL'] || process.env['DATABASE_URL'];
const role = process.env['APP_DB_ROLE'] ?? 'hospital_app';
const password = process.env['APP_DB_PASSWORD'];

if (!ownerUrl) throw new Error('Set MIGRATION_DATABASE_URL (or DATABASE_URL) to the database owner.');
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) throw new Error('APP_DB_ROLE must be a plain lower-case name.');
if (!password || password.length < 16) throw new Error('Set APP_DB_PASSWORD to at least 16 characters.');

const client = new pg.Client({ connectionString: ownerUrl });
await client.connect();
try {
  const { rows } = await client.query<{ db: string; owner: string }>('SELECT current_database() AS db, current_user AS owner');
  const { db, owner } = rows[0]!;
  const exists = (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount === 1;
  const pass = client.escapeLiteral(password);
  const id = client.escapeIdentifier.bind(client);

  await client.query('BEGIN');
  await client.query(exists ? `ALTER ROLE ${id(role)} WITH LOGIN PASSWORD ${pass}` : `CREATE ROLE ${id(role)} WITH LOGIN PASSWORD ${pass}`);
  await client.query(`ALTER ROLE ${id(role)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
  await client.query(`GRANT CONNECT ON DATABASE ${id(db)} TO ${id(role)}`);
  // No one but the owner creates objects in the schema.
  await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await client.query(`GRANT USAGE ON SCHEMA public TO ${id(role)}`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${id(role)}`);
  await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${id(role)}`);
  await client.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${id(owner)} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${id(role)}`);
  await client.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${id(owner)} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${id(role)}`);
  // The audit log: add rows and read them, nothing else. The migrations table is the owner's.
  await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM ${id(role)}`);
  await client.query(`REVOKE ALL ON _prisma_migrations FROM ${id(role)}`);
  await client.query('COMMIT');
  console.log(`${exists ? 'Updated' : 'Created'} ${role} on ${db}. Point DATABASE_URL at it.`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await client.end();
}
