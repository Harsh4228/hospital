import { env } from '../config/env.ts';
import { Prisma } from './client.ts';

// Prisma codes for "the API cannot use the database at all", as opposed to a bad query.
// https://www.prisma.io/docs/orm/reference/error-reference
const CONNECTION_CODES = new Set(['P1000', 'P1001', 'P1002', 'P1003', 'P1010', 'P1017', 'P2021']);

// A raw query ($queryRaw) reports the same problems as P2010 with PostgreSQL's own SQLSTATE.
const SQLSTATE_TO_CODE: Record<string, string> = {
  '28P01': 'P1000', // password authentication failed
  '28000': 'P1000', // invalid authorization
  '3D000': 'P1003', // database does not exist
  '42501': 'P1010', // insufficient privilege
  '42P01': 'P2021', // table does not exist
  '3F000': 'P2021', // schema does not exist (module schemas come from a migration)
};

function prismaCode(err: unknown) {
  if (err instanceof Prisma.PrismaClientInitializationError) return err.errorCode;
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return undefined;
  if (err.code !== 'P2010') return err.code;
  const adapterCause = (err.meta?.driverAdapterError as { cause?: { originalCode?: string } } | undefined)?.cause;
  const sqlState = String(adapterCause?.originalCode ?? err.meta?.code ?? '');
  return SQLSTATE_TO_CODE[sqlState] ?? (sqlState.startsWith('08') ? 'P1001' : err.code);
}

// Where DATABASE_URL points, without its password, so log lines can name it safely.
function target(databaseUrl: string) {
  try {
    const url = new URL(databaseUrl);
    return { user: decodeURIComponent(url.username), host: `${url.hostname}:${url.port || 5432}`, database: url.pathname.slice(1) };
  } catch {
    return { user: '?', host: '?', database: '?' };
  }
}

// A one-line explanation, with the fix, when an error means the database is unreachable or not
// set up; null for any other error. Never contains the password.
export function describeConnectionProblem(err: unknown, databaseUrl = env.DATABASE_URL): string | null {
  const code = prismaCode(err);
  if (!code || !CONNECTION_CODES.has(code)) return null;

  const { user, host, database } = target(databaseUrl);
  switch (code) {
    case 'P1000':
      return `Database login failed for "${user}". Check the password in DATABASE_URL (backend/.env); if this login does not exist yet, run npm run db:app-role.`;
    case 'P1001':
    case 'P1002':
    case 'P1017':
      return `Cannot reach PostgreSQL at ${host}. Start PostgreSQL, or fix the host and port in DATABASE_URL (backend/.env).`;
    case 'P1003':
      return `Database "${database}" does not exist on ${host}. Run npm run db:deploy to create it.`;
    case 'P1010':
      return `The login "${user}" may not use database "${database}". Run npm run db:app-role to grant it.`;
    default:
      return `The database tables are missing or out of date. Run npm run db:deploy.`;
  }
}
