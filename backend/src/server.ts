import { createApp } from './app.ts';
import { logger } from './common/logger.ts';
import { env } from './config/env.ts';
import { prisma } from './database/client.ts';

const server = createApp().listen(env.PORT, () => {
  logger.info(`Hospita API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
