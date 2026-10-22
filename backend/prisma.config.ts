import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'src/database/schema',
  migrations: {
    path: 'src/database/migrations',
    seed: 'node src/database/seed.ts',
  },
  // Migrations run as the database owner; the API itself runs as a restricted login
  // (see src/database/app-role.ts). Without MIGRATION_DATABASE_URL both use DATABASE_URL.
  datasource: {
    url: process.env['MIGRATION_DATABASE_URL'] || process.env['DATABASE_URL'],
  },
});
