import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { buildMigrationUrl } from './src/database/pg-config.ts';

const rawUrl = process.env['MIGRATION_DATABASE_URL'] || process.env['DATABASE_URL'];

export default defineConfig({
  schema: 'src/database/schema',
  migrations: {
    path: 'src/database/migrations',
    seed: 'node src/database/seed.ts',
  },
  // Migrations run as the database owner; the API itself runs as a restricted login
  // (see src/database/app-role.ts). Without MIGRATION_DATABASE_URL both use DATABASE_URL.
  datasource: {
    url: buildMigrationUrl(rawUrl, process.env['DATABASE_SSL_CA']),
    // An empty scratch database in your local PostgreSQL (see docs/migrations.md) that `migrate dev`
    // and `db:check` replay the migrations on. Never the real database.
    shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'],
  },
});
