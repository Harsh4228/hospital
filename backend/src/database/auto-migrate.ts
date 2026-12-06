import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { logger } from '../common/logger.ts';
import { env } from '../config/env.ts';
import { buildPgConfig } from './pg-config.ts';

const execFileAsync = promisify(execFile);

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = resolve(THIS_DIR, '..', '..');
const MIGRATIONS_DIR = join(THIS_DIR, 'migrations');
const PRISMA_CLI = join(BACKEND_ROOT, 'node_modules', 'prisma', 'build', 'index.js');

export interface AppliedMigrationRow {
  migration_name: string;
  finished_at: Date | string | null;
  rolled_back_at: Date | string | null;
}

export interface AutoMigrateResult {
  status: 'disabled' | 'up-to-date' | 'applied';
  pending: string[];
}

export function listDiskMigrations(migrationsDir = MIGRATIONS_DIR): string[] {
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(migrationsDir, entry.name, 'migration.sql')))
    .map((entry) => entry.name)
    .sort();
}

export function findPendingMigrations(diskMigrations: string[], rows: AppliedMigrationRow[]) {
  const applied = new Set<string>();
  const unfinished: string[] = [];

  for (const row of rows) {
    if (row.rolled_back_at !== null) continue;
    if (row.finished_at !== null) {
      applied.add(row.migration_name);
    } else {
      unfinished.push(row.migration_name);
    }
  }

  const pending = diskMigrations.filter((name) => !applied.has(name));
  return { pending, unfinished };
}

async function readAppliedRows(connectionString: string, sslCa?: string): Promise<AppliedMigrationRow[] | null> {
  const client = new pg.Client(buildPgConfig(connectionString, { sslCa }));
  await client.connect();
  try {
    const res = await client.query<AppliedMigrationRow>(
      'SELECT migration_name, finished_at, rolled_back_at FROM public._prisma_migrations',
    );
    return res.rows;
  } catch (err) {
    // 42P01 = _prisma_migrations does not exist yet on a brand-new database.
    if ((err as { code?: string }).code === '42P01') return null;
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

/**
 * Checks `_prisma_migrations` against `src/database/migrations` and runs
 * `prisma migrate deploy` when the database is empty or behind on migrations.
 * Fast (~10ms) when the schema is already up to date so dev watch reloads stay snappy.
 */
export async function runAutoMigrations(): Promise<AutoMigrateResult> {
  if (!env.AUTO_MIGRATE) {
    return { status: 'disabled', pending: [] };
  }

  const diskMigrations = listDiskMigrations();
  if (diskMigrations.length === 0) {
    return { status: 'up-to-date', pending: [] };
  }

  const migrationUrl = process.env['MIGRATION_DATABASE_URL'] || env.DATABASE_URL;
  const rows = await readAppliedRows(migrationUrl, env.DATABASE_SSL_CA);
  const { pending, unfinished } = rows
    ? findPendingMigrations(diskMigrations, rows)
    : { pending: diskMigrations, unfinished: [] as string[] };

  if (pending.length === 0 && unfinished.length === 0) {
    logger.debug('Database migrations are up to date');
    return { status: 'up-to-date', pending: [] };
  }

  if (!existsSync(PRISMA_CLI)) {
    throw new Error(
      `Found ${pending.length} pending migration(s), but Prisma CLI is not installed at ${PRISMA_CLI}. Run "npm run db:deploy" or install Prisma.`,
    );
  }

  logger.info(
    { count: pending.length, migrations: pending },
    `Applying ${pending.length} pending database migration(s)...`,
  );

  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
      cwd: BACKEND_ROOT,
      env: process.env,
    });
    if (stdout.trim()) logger.info(stdout.trim());
    if (stderr.trim()) logger.warn(stderr.trim());
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message: string };
    const detail = [execErr.stdout, execErr.stderr].filter(Boolean).join('\n').trim() || execErr.message;
    throw new Error(`Auto-migration failed: ${detail}`);
  }

  logger.info({ count: pending.length }, 'Database migrations applied');
  return { status: 'applied', pending };
}

