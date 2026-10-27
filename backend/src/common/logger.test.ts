import { describe, expect, it } from 'vitest';
import { requestErrorObject, requestLogSerializers } from './logger.ts';

describe('request log lines', () => {
  it('keep the path but drop the query string, which can hold names and phone numbers', () => {
    const line = requestLogSerializers.req({
      id: 'r1',
      method: 'GET',
      url: '/api/v1/patients?search=Anita%20Sharma&phone=9876543210',
      remoteAddress: '10.0.0.5',
      // Anything else pino passes in (headers, cookies) must not come out.
      ...({ headers: { cookie: 'hs_access=secret' } } as object),
    });
    expect(line).toEqual({ id: 'r1', method: 'GET', path: '/api/v1/patients', ip: '10.0.0.5' });
    expect(JSON.stringify(line)).not.toMatch(/Anita|9876543210|secret/);
  });

  it('keep only the status of a response', () => {
    expect(requestLogSerializers.res({ statusCode: 200, ...({ headers: { 'set-cookie': 'x' } } as object) })).toEqual({ statusCode: 200 });
  });
});

describe('failed request lines', () => {
  it('drop the made-up error pino-http adds to every 5xx, which the error handler already logged', () => {
    const value = { res: { statusCode: 500 }, err: new Error('failed with status code 500'), responseTime: 12 };
    expect(requestErrorObject({}, { statusCode: 500 }, value.err, value)).toEqual({ res: { statusCode: 500 }, responseTime: 12 });
  });

  it('keep a real error', () => {
    const err = new Error('socket hang up');
    const value = { res: { statusCode: 500 }, err, responseTime: 12 };
    expect(requestErrorObject({}, { statusCode: 500 }, err, value)).toBe(value);
  });
});
