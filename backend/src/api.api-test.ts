// End-to-end API tests against a running API and a real database: every response is checked
// against openapi.yaml, and the rules that only show under concurrency are exercised for real.
//
//   API_URL=http://localhost:4100 ADMIN_EMAIL=admin@hospital.local ADMIN_PASSWORD=... npm run test:api
//
// It creates users, patients and departments, so point it at a test database, never production.
import { beforeAll, describe, expect, it } from 'vitest';
import { assertMatchesContract } from './test/contract.ts';

const API = process.env['API_URL'] ?? 'http://localhost:4100';
const ADMIN_EMAIL = process.env['ADMIN_EMAIL'] ?? 'admin@hospital.local';
const ADMIN_PASSWORD = process.env['ADMIN_PASSWORD'];

interface Res {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// One browser: keeps its cookies.
function client() {
  const jar = new Map<string, string>();
  return async function call(method: string, template: string, opts: { params?: Record<string, string>; body?: unknown; query?: string; headers?: Record<string, string>; contract?: boolean } = {}): Promise<Res> {
    const path = template.replace(/\{(\w+)\}/g, (_m, k: string) => opts.params?.[k] ?? `{${k}}`);
    const res = await fetch(`${API}/api/v1${path}${opts.query ? `?${opts.query}` : ''}`, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...opts.headers,
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i).trim();
      const value = pair!.slice(i + 1);
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    if (opts.contract !== false) assertMatchesContract(method, template, res.status, body);
    return { status: res.status, body };
  };
}

const stamp = `${Date.now() % 1e8}`;
let admin: ReturnType<typeof client>;
let roles: { id: string; key: string }[];

beforeAll(async () => {
  if (!ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD (and API_URL) to run the API tests.');
  admin = client();
  const r = await admin('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(r.status).toBe(200);
  roles = (await admin('GET', '/roles')).body.data;
});

async function newUser(roleKeys: string[], label: string) {
  const email = `${label}${stamp}${Math.floor(Math.random() * 1000)}@hospital.test`;
  const r = await admin('POST', '/users', {
    body: { email, fullName: `${label} ${stamp}`, phone: null, roleIds: roleKeys.map((k) => roles.find((x) => x.key === k)!.id), temporaryPassword: 'TempPass2026' },
  });
  expect(r.status).toBe(201);
  const c = client();
  await c('POST', '/auth/login', { body: { email, password: 'TempPass2026' } });
  await c('POST', '/auth/change-password', { body: { currentPassword: 'TempPass2026', newPassword: 'ApiTest2026pass' } });
  return { call: c, id: r.body.data.id as string };
}

describe('every list and read matches the contract', () => {
  it.each([
    ['/auth/me', ''],
    ['/auth/sessions', ''],
    ['/users', 'pageSize=5'],
    ['/roles', ''],
    ['/permissions', ''],
    ['/settings/hospital', ''],
    ['/settings/departments', 'pageSize=5'],
    ['/settings/taxes', ''],
    ['/settings/services', 'pageSize=5'],
    ['/settings/id-formats', ''],
    ['/audit-logs', 'pageSize=5'],
    ['/patients', 'pageSize=5'],
    ['/staff', 'pageSize=5'],
  ])('GET %s', async (path, query) => {
    const r = await admin('GET', path, { query });
    expect(r.status).toBe(200);
  });
});

describe('a patient from registration to vitals', () => {
  let id: string;
  let version: number;

  it('registers, reads and edits a patient', async () => {
    let r = await admin('POST', '/patients', {
      body: { firstName: 'Contract', middleName: 'Test', lastName: stamp, gender: 'FEMALE', dateOfBirth: '1990-05-01', phone: `97${stamp.padStart(8, '0').slice(-8)}`, confirmNotDuplicate: true },
    });
    expect(r.status).toBe(201);
    id = r.body.data.id;
    r = await admin('GET', '/patients/{id}', { params: { id } });
    expect(r.status).toBe(200);
    version = r.body.data.version;
    r = await admin('PATCH', '/patients/{id}', { params: { id }, body: { city: 'Pune', version } });
    expect(r.status).toBe(200);
    version = r.body.data.version;
  });

  it('records history and vitals', async () => {
    let r = await admin('PUT', '/patients/{id}/medical-history', {
      params: { id },
      body: {
        bloodGroup: 'B_POS',
        noKnownAllergies: false,
        allergies: [{ kind: 'DRUG', allergen: 'Sulfa', reaction: null, severity: 'MODERATE' }],
        conditions: [{ description: 'Hypertension', icd10Code: 'I10', year: 2019, notes: null }],
        surgeries: [],
        version,
      },
    });
    expect(r.status).toBe(200);
    r = await admin('POST', '/patients/{id}/vitals', { params: { id }, body: { systolic: 150, diastolic: 95, pulse: 88 } });
    expect(r.status).toBe(201);
    expect(r.body.data.flags.bp).toBe('H');
    r = await admin('GET', '/patients/{id}/vitals', { params: { id }, query: 'pageSize=5' });
    expect(r.status).toBe(200);
    r = await admin('GET', '/patients/{id}/timeline', { params: { id } });
    expect(r.status).toBe(200);
  });

  it('refuses an edit from an old copy', async () => {
    const r = await admin('PATCH', '/patients/{id}', { params: { id }, body: { city: 'Nashik', version: 1 } });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('STALE_RECORD');
  });
});

describe('under concurrency', () => {
  it('gives ten patients registered at once ten different MRNs', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        admin('POST', '/patients', {
          body: { firstName: `Burst${i}`, lastName: stamp, gender: 'MALE', ageYears: 30, phone: `96${String(i).padStart(2, '0')}${stamp.slice(-6)}`, confirmNotDuplicate: true },
        }),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const mrns = new Set(results.map((r) => r.body.data.mrn));
    expect(mrns.size).toBe(10);
  });

  it('creates once when the same create is sent five times at once with one key', async () => {
    const code = `C${stamp.slice(-6)}`;
    const key = `api-test-${stamp}`;
    const body = { code, name: `Concurrent ${code}`, kind: 'SUPPORT' };
    const results = await Promise.all(Array.from({ length: 5 }, () => admin('POST', '/settings/departments', { body, headers: { 'Idempotency-Key': key }, contract: false })));
    const created = results.filter((r) => r.status === 201);
    expect(created.length).toBeGreaterThanOrEqual(1);
    expect(new Set(created.map((r) => r.body.data.id)).size).toBe(1);
    expect(results.every((r) => r.status === 201 || (r.status === 409 && r.body.code === 'REQUEST_IN_PROGRESS'))).toBe(true);
    const list = await admin('GET', '/settings/departments', { query: `search=${code}` });
    expect(list.body.data.filter((d: { code: string }) => d.code === code)).toHaveLength(1);
  });

  it('lets only one of three simultaneous saves from the same version through', async () => {
    const dept = (await admin('GET', '/settings/departments', { query: 'pageSize=1' })).body.data[0];
    const results = await Promise.all([1, 2, 3].map((n) => admin('PATCH', '/settings/departments/{id}', { params: { id: dept.id }, body: { name: dept.name, version: dept.version }, contract: n === 1 })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  // Only meaningful when this login is the one active Admin: with a third Admin, both
  // deactivations are allowed.
  it('never lets two Admins deactivating each other leave the hospital without one', async (t) => {
    const adminRole = roles.find((r) => r.key === 'admin')!;
    const activeAdmins = (await admin('GET', '/users', { query: `roleId=${adminRole.id}&isActive=true&pageSize=100` })).body.data;
    if (activeAdmins.length !== 1) return t.skip(`needs exactly one active Admin, found ${activeAdmins.length}`);

    const me = (await admin('GET', '/auth/me')).body.data.user;
    const other = await newUser(['admin'], 'apiadmin');
    const otherUser = (await admin('GET', '/users/{id}', { params: { id: other.id } })).body.data;
    const [a, b] = await Promise.all([
      admin('PATCH', '/users/{id}', { params: { id: other.id }, body: { isActive: false, version: otherUser.version }, contract: false }),
      other.call('PATCH', '/users/{id}', { params: { id: me.id }, body: { isActive: false, version: me.version }, contract: false }),
    ]);
    // Whoever won, end with the main Admin active and the extra one not.
    if (b.status === 200) {
      const mine = (await other.call('GET', '/users/{id}', { params: { id: me.id }, contract: false })).body.data;
      await other.call('PATCH', '/users/{id}', { params: { id: me.id }, body: { isActive: true, version: mine.version }, contract: false });
      await admin('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
      const extra = (await admin('GET', '/users/{id}', { params: { id: other.id }, contract: false })).body.data;
      await admin('PATCH', '/users/{id}', { params: { id: other.id }, body: { isActive: false, version: extra.version }, contract: false });
    }
    expect([a.status, b.status].sort()).toEqual([200, 422]);
  });
});
