import { createApp } from './app.ts';
import { logger } from './common/logger.ts';
import { env } from './config/env.ts';
import { prisma } from './database/client.ts';

// Express 5 passes listen errors (such as a port already in use) to this callback.
const server = createApp().listen(env.PORT, (error?: Error) => {
  if (error) {
    const inUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    logger.fatal(
      inUse ? `Port ${env.PORT} is already in use by another program. Set PORT in .env to a free port.` : error.message,
    );
    process.exit(1);
  }
  logger.info(`Hospital API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
});

// Also runs on every dev restart (`npm run dev` sends SIGTERM), so it must free the port fast:
// idle keep-alive connections would otherwise hold it and the new process could not start.
async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  setTimeout(() => process.exit(0), 5_000).unref();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
