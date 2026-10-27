import { describe, expect, it } from 'vitest';
import { Prisma } from './client.ts';
import { describeConnectionProblem } from './connection-problem.ts';

const URL_WITH_PASSWORD = 'postgresql://hospital_app:S3cret-Pa55@db.internal:6543/hospital';
const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: 'test', meta });
// How the PostgreSQL adapter reports a raw-query failure (shape seen from Prisma 7.10).
const rawQueryError = (sqlState: string) => prismaError('P2010', { driverAdapterError: { name: 'DriverAdapterError', cause: { originalCode: sqlState } } });

describe('database connection problems', () => {
  it('turn a failed login into one line that names the login and the fix', () => {
    const message = describeConnectionProblem(prismaError('P1000'), URL_WITH_PASSWORD);
    expect(message).toContain('"hospital_app"');
    expect(message).toContain('npm run db:app-role');
  });

  it('never include the database password', () => {
    for (const code of ['P1000', 'P1001', 'P1003', 'P1010', 'P2021']) {
      const message = describeConnectionProblem(prismaError(code), URL_WITH_PASSWORD)!;
      expect(message).toBeTruthy();
      expect(message).not.toContain('S3cret-Pa55');
    }
  });

  it('read raw-query failures by their PostgreSQL code', () => {
    expect(describeConnectionProblem(rawQueryError('28P01'), URL_WITH_PASSWORD)).toContain('login failed for "hospital_app"');
    expect(describeConnectionProblem(rawQueryError('08006'), URL_WITH_PASSWORD)).toContain('db.internal:6543');
    expect(describeConnectionProblem(rawQueryError('22P02'))).toBeNull();
  });

  it('point to db:deploy when the tables are missing', () => {
    expect(describeConnectionProblem(prismaError('P2021'))).toContain('npm run db:deploy');
  });

  it('ignore ordinary query errors, which keep their stack trace', () => {
    expect(describeConnectionProblem(prismaError('P2002'))).toBeNull();
    expect(describeConnectionProblem(new Error('boom'))).toBeNull();
  });
});
