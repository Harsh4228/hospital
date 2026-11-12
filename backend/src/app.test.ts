// API-level checks of the cross-cutting rules: default deny, permissions, error shape.
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from './test/context.ts';
import { mockDbModule } from './test/mock-db.ts';

vi.mock('./database/client.ts', () => mockDbModule());
vi.mock('./modules/auth/session-cache.ts', () => ({
  loadSessionUser: vi.fn(),
  isSessionActive: vi.fn(async (sid: string) => sid !== 'ended-session'),
  forgetUser: vi.fn(),
  forgetAllUsers: vi.fn(),
  forgetSessions: vi.fn(),
}));
vi.mock('./modules/settings/settings.service.ts', () => ({
  LOGO_MAX_BYTES: 1024 * 1024,
  settingsService: { listTaxes: vi.fn(async () => ({ data: [] })), createTax: vi.fn() },
}));

const { createApp } = await import('./app.ts');
const { loadSessionUser } = await import('./modules/auth/session-cache.ts');
const { signAccessToken } = await import('./modules/auth/tokens.ts');

const app = createApp();
const token = signAccessToken('u1', 'live-session');

function loginAs(permissions: string[], overrides = {}) {
  vi.mocked(loadSessionUser).mockResolvedValue(makeCtx(permissions, overrides).user);
}

beforeEach(() => {
  vi.mocked(loadSessionUser).mockResolvedValue(null);
});

describe('access control', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/v1/settings/taxes');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ code: 'UNAUTHORIZED', message: expect.any(String), details: null });
  });

  it('returns 401 for a tampered token', async () => {
    loginAs(['settings.read']);
    const res = await request(app).get('/api/v1/settings/taxes').set('Authorization', `Bearer ${token}x`);
    expect(res.status).toBe(401);
  });

  it('returns 403 without the permission', async () => {
    loginAs(['users.read']);
    const res = await request(app).get('/api/v1/settings/taxes').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('allows a user with the permission', async () => {
    loginAs(['settings.read']);
    const res = await request(app).get('/api/v1/settings/taxes').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });

  it('blocks everything but the password change while a temporary password is in use', async () => {
    loginAs(['settings.read'], { mustChangePassword: true });
    const res = await request(app).get('/api/v1/settings/taxes').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('refuses an access token whose session was ended', async () => {
    loginAs(['settings.read']);
    const ended = signAccessToken('u1', 'ended-session');
    const res = await request(app).get('/api/v1/settings/taxes').set('Authorization', `Bearer ${ended}`);
    expect(res.status).toBe(401);
  });

  it('reads the access token from the cookie too', async () => {
    loginAs(['settings.read']);
    const res = await request(app).get('/api/v1/settings/taxes').set('Cookie', `hs_access=${token}`);
    expect(res.status).toBe(200);
  });
});

describe('errors', () => {
  it('returns field errors as VALIDATION_ERROR', async () => {
    loginAs(['settings.masters.manage']);
    const res = await request(app).post('/api/v1/settings/taxes').set('Authorization', `Bearer ${token}`).send({ name: '', rateBasisPoints: 1.5 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details.map((d: { path: string }) => d.path).sort()).toEqual(['name', 'rateBasisPoints']);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_REQUEST');
  });

  it('returns 404 in the standard shape for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ code: 'NOT_FOUND', details: null });
  });

  it('sends a request id on every response', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.headers['x-request-id']).toEqual(expect.any(String));
  });
});

describe('client IP', () => {
  it('trusts X-Forwarded-For from the web container on a private network, not from the internet', () => {
    const trusted = app.get('trust proxy fn') as (addr: string, hop: number) => boolean;
    expect(trusted('127.0.0.1', 0)).toBe(true);
    expect(trusted('172.18.0.3', 0)).toBe(true);
    expect(trusted('10.0.0.5', 0)).toBe(true);
    expect(trusted('203.0.113.9', 0)).toBe(false);
  });
});
