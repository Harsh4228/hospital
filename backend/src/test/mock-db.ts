import { vi } from 'vitest';

// Stand-in for database/client.ts in unit tests. $transaction runs the callback with a
// placeholder transaction client; the repositories under test are mocked, so it is never queried.
export const tx = { __tx: true };

export function mockDbModule() {
  return {
    prisma: {
      $transaction: vi.fn(async (arg: unknown) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg as unknown[]))),
    },
    Prisma: { PrismaClientKnownRequestError: class extends Error {} },
  };
}
