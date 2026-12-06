// Empties every table in the dev database (all rows, sequences restarted), keeping the schema and
// the migration history. Use it to start over before `db:seed` and `db:demo-data`. Runs as the
// database owner, because the audit log refuses TRUNCATE for the app login (decision 0009): the
// append-only triggers are skipped for this one transaction only and stay in place. Never in
// production, and only with --yes.
//
//   npm run db:wipe -- --yes
import 'dotenv/config';
import pg from 'pg';
import { moduleSchemas } from './module-schemas.ts';
import { buildPgConfig } from './pg-config.ts';

const ownerUrl = process.env['MIGRATION_DATABASE_URL'];

if (process.env['NODE_ENV'] === 'production') throw new Error('db:wipe never runs in production.');
if (!process.argv.includes('--yes')) {
  console.error('This deletes every row in the database. Run again with --yes: npm run db:wipe -- --yes');
  process.exit(1);
}
if (!ownerUrl) throw new Error('Set MIGRATION_DATABASE_URL to the database owner.');

const client = new pg.Client(buildPgConfig(ownerUrl, { sslCa: process.env['DATABASE_SSL_CA'] }));
await client.connect();
try {
  // Every table in the module schemas; _prisma_migrations lives in public and is kept.
  const { rows } = await client.query<{ schemaname: string; tablename: string }>(
    'SELECT schemaname, tablename FROM pg_tables WHERE schemaname = ANY($1::text[]) ORDER BY schemaname, tablename',
    [moduleSchemas()],
  );
  if (rows.length === 0) {
    console.log('No tables to empty.');
  } else {
    const id = client.escapeIdentifier.bind(client);
    const tables = rows.map((r) => `${id(r.schemaname)}.${id(r.tablename)}`).join(', ');
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
    await client.query('COMMIT');
    console.log(`Emptied ${rows.length} tables.`);
  }
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await client.end();
}
