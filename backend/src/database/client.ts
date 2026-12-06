import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env.ts';
import { Prisma, PrismaClient } from './generated/client.ts';
import { buildPgConfig } from './pg-config.ts';

export const prisma = new PrismaClient({
  // Every session runs in UTC. The adapter sends dates as UTC wall-clock text without an offset,
  // so a server whose time zone is, say, Asia/Kolkata would otherwise store every time 5.5 hours off.
  adapter: new PrismaPg(
    buildPgConfig(env.DATABASE_URL, {
      sslCa: env.DATABASE_SSL_CA,
      options: '-c TimeZone=UTC',
    }),
  ),
});

// Repositories accept either the client or a transaction, so a service can run several
// repository calls inside one transaction.
export type Db = typeof prisma | Prisma.TransactionClient;

export * from './generated/enums.ts';
export { Prisma };
