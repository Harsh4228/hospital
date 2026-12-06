import { createApp } from './app.ts';
import { logger } from './common/logger.ts';
import { env } from './config/env.ts';
import { runAutoMigrations } from './database/auto-migrate.ts';
import { prisma } from './database/client.ts';
import { describeConnectionProblem } from './database/connection-problem.ts';

let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;

async function start() {
  try {
    await runAutoMigrations();
  } catch (err) {
    logger.error(describeConnectionProblem(err) ?? (err as Error).message);
  }

  // Express 5 passes listen errors (such as a port already in use) to this callback.
  server = createApp().listen(env.PORT, (error?: Error) => {
    if (error) {
      const inUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
      logger.fatal(
        inUse ? `Port ${env.PORT} is already in use by another program. Set PORT in .env to a free port.` : error.message,
      );
      process.exit(1);
    }
    logger.info(`Hospital API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
    void checkDatabase();
  });
}

// Says at startup whether the database works, instead of on the first login. The API keeps
// running either way, so it recovers as soon as the database is fixed.
async function checkDatabase() {
  try {
    // A table in a module schema (decision 0024): proves the login can reach the tables, not just connect.
    await prisma.$queryRaw`SELECT 1 FROM auth.auth_user LIMIT 1`;
    logger.info('Database connected');
  } catch (err) {
    logger.error(describeConnectionProblem(err) ?? `Database check failed: ${(err as Error).message}`);
  }
}

// Also runs on every dev restart (`npm run dev` sends SIGTERM), so it must free the port fast:
// idle keep-alive connections would otherwise hold it and the new process could not start.
async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  setTimeout(() => process.exit(0), 5_000).unref();
  if (!server) {
    await prisma.$disconnect();
    process.exit(0);
  }
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void start();
