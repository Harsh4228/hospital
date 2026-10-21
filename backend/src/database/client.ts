import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env.ts';
import { Prisma, PrismaClient } from './generated/client.ts';

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

// Repositories accept either the client or a transaction, so a service can run several
// repository calls inside one transaction.
export type Db = typeof prisma | Prisma.TransactionClient;

export { Prisma };
