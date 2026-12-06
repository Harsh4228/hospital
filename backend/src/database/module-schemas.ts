import { readFileSync } from 'node:fs';

// The Postgres schemas the modules' tables live in (decision 0024): the `schemas` list of the
// datasource in schema/schema.prisma, so there is one list to keep up to date. Prisma's own
// _prisma_migrations table stays in public and is not one of them.
export function moduleSchemas(): string[] {
  const source = readFileSync(new URL('./schema/schema.prisma', import.meta.url), 'utf8');
  const list = source.match(/^\s*schemas\s*=\s*\[([^\]]*)\]/m)?.[1];
  if (!list) throw new Error('No schemas list in src/database/schema/schema.prisma.');
  return [...list.matchAll(/"([a-z_][a-z0-9_]*)"/g)].map((m) => m[1]!);
}
