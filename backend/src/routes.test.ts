// Every route, checked from the route table rather than by hand, so a new route cannot slip
// through: it must deny without its permission, and it must be documented in openapi.yaml.
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { makeCtx } from './test/context.ts';
import { mockDbModule } from './test/mock-db.ts';

vi.mock('./database/client.ts', () => mockDbModule());
vi.mock('./modules/auth/session-cache.ts', () => ({
  loadSessionUser: vi.fn(),
  isSessionActive: vi.fn(async () => true),
  forgetUser: vi.fn(),
  forgetAllUsers: vi.fn(),
  forgetSessions: vi.fn(),
}));

const { createApp } = await import('./app.ts');
const { routeTable } = await import('./common/router.ts');
const { loadSessionUser } = await import('./modules/auth/session-cache.ts');
const { signAccessToken } = await import('./modules/auth/tokens.ts');
const { PERMISSIONS } = await import('./modules/auth/permissions.ts');

const app = createApp();
const token = signAccessToken('u1', 'live-session');
const ALL = Object.keys(PERMISSIONS);
const openApi = parseYaml(readFileSync(new URL('../openapi.yaml', import.meta.url), 'utf8')) as {
  paths: Record<string, Record<string, { description?: string }>>;
};

// /users/:id -> /users/{id}; a sample path with real-looking ids for requests.
const toOpenApi = (path: string) => path.replace(/:(\w+)/g, '{$1}');
const sample = (path: string) => `/api/v1${path.replace(/:(\w+)/g, (_m, name) => (name === 'key' ? 'patient_mrn' : '00000000-0000-7000-8000-000000000001'))}`;
const call = (method: string, path: string) => {
  const r = request(app)[method as 'get'](sample(path));
  return method === 'get' || method === 'delete' ? r : r.send({});
};

const loginWith = (permissions: string[], overrides = {}) => vi.mocked(loadSessionUser).mockResolvedValue(makeCtx(permissions, overrides).user);

beforeEach(() => {
  vi.mocked(loadSessionUser).mockResolvedValue(null);
});

const guarded = routeTable.filter((r) => r.access !== 'public');
const label = (r: (typeof routeTable)[number]) => `${r.method.toUpperCase()} ${r.path}`;

describe('route table', () => {
  it('has the routes', () => {
    expect(routeTable.length).toBeGreaterThan(40);
  });
});

describe.each(guarded.map((r) => [label(r), r] as const))('%s', (_name, route) => {
  it('refuses a request without a login', async () => {
    const res = await call(route.method, route.path);
    expect(res.status).toBe(401);
  });

  if (typeof route.access === 'object') {
    const required: string[] = 'permission' in route.access ? [route.access.permission] : [...route.access.anyPermission];
    it(`refuses a user without ${required.join(' or ')}`, async () => {
      loginWith(ALL.filter((p) => !required.includes(p)));
      const res = await call(route.method, route.path).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  }

  if (route.access !== 'session') {
    it('refuses a user who must still change a temporary password', async () => {
      loginWith(ALL, { mustChangePassword: true });
      const res = await call(route.method, route.path).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    });
  }
});

describe('openapi.yaml', () => {
  it('documents every route', () => {
    const missing = routeTable.filter((r) => !openApi.paths[toOpenApi(r.path)]?.[r.method]).map(label);
    expect(missing).toEqual([]);
  });

  it('has no operation without a route', () => {
    const routes = new Set(routeTable.map((r) => `${r.method} ${toOpenApi(r.path)}`));
    const extra = Object.entries(openApi.paths).flatMap(([path, ops]) =>
      Object.keys(ops)
        .filter((m) => ['get', 'post', 'put', 'patch', 'delete'].includes(m))
        .filter((m) => !routes.has(`${m} ${path}`))
        .map((m) => `${m.toUpperCase()} ${path}`),
    );
    expect(extra).toEqual([]);
  });

  it('names the permission each route needs', () => {
    const wrong = routeTable.flatMap((r) => {
      if (typeof r.access !== 'object') return [];
      const required: string[] = 'permission' in r.access ? [r.access.permission] : [...r.access.anyPermission];
      const description = openApi.paths[toOpenApi(r.path)]?.[r.method]?.description ?? '';
      return required.every((p) => description.includes(p)) ? [] : [`${label(r)} should mention ${required.join(', ')}`];
    });
    expect(wrong).toEqual([]);
  });
});
