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
  return async function call(method: string, template: string, opts: { params?: Record<string, string>; body?: unknown; query?: string; headers?: Record<string, string>; contract?: boolean; binary?: boolean } = {}): Promise<Res> {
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
    if (opts.binary) return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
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

describe('from booking to bill, consent and the patient link', () => {
  const unique = () => `${Date.now() % 1e6}${Math.floor(Math.random() * 100)}`.padStart(8, '0').slice(-8);
  const statuses = (results: Res[]) => results.map((r) => r.status).sort();
  let consult: string;
  let xray: string;
  let today: string;
  let tomorrow: string;

  async function newPatient() {
    const phone = `96${unique()}`;
    const r = await admin('POST', '/patients', { body: { firstName: 'Flow', lastName: stamp, gender: 'FEMALE', dateOfBirth: '1990-05-01', phone, confirmNotDuplicate: true } });
    expect(r.status).toBe(201);
    return { id: r.body.data.id as string, phone };
  }

  async function newService(name: string, category: string, priceMinor: number, taxId: string | null) {
    const r = await admin('POST', '/settings/services', { body: { code: `${name}${stamp}`, name, category, departmentId: null, priceMinor, taxId }, contract: false });
    expect(r.status).toBe(201);
    return r.body.data.id as string;
  }

  beforeAll(async () => {
    const { timezone } = (await admin('GET', '/settings/hospital')).body.data;
    const dayIn = (at: number) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
    today = dayIn(Date.now());
    tomorrow = dayIn(Date.now() + 86_400_000);
    const tax = await admin('POST', '/settings/taxes', { body: { name: `GST ${stamp}`, rateBasisPoints: 1800 }, contract: false });
    expect(tax.status).toBe(201);
    consult = await newService('CONSULT', 'CONSULTATION', 50000, null);
    xray = await newService('XRAY', 'IMAGING', 20000, tax.body.data.id);
  });

  it('takes a bill from draft to paid, with deposits and refunds', async () => {
    const patient = await newPatient();
    let r = await admin('POST', '/billing/bills', {
      body: { patientId: patient.id, items: [{ serviceId: consult, quantity: 1 }, { serviceId: xray, quantity: 2, discountMinor: 1000 }], discountReason: 'Staff family' },
    });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'DRAFT', billNumber: null, totalMinor: 96020 });
    const billId = r.body.data.id as string;

    // Replacing a draft's lines leaves only the new ones in every view.
    r = await admin('PATCH', '/billing/bills/{id}', { params: { id: billId }, body: { items: [{ serviceId: consult, quantity: 1 }, { serviceId: xray, quantity: 2, discountMinor: 1000 }], version: r.body.data.version } });
    expect(r.status).toBe(200);
    expect(r.body.data.items).toHaveLength(2);
    expect(r.body.data.itemCount).toBe(2);
    r = await admin('POST', '/billing/bills/{id}/finalise', { params: { id: billId }, body: { version: r.body.data.version } });
    expect(r.status).toBe(200);
    expect(r.body.data.billNumber).toBeTruthy();

    const pay = (amountMinor: number, extra: Record<string, unknown> = {}) =>
      admin('POST', '/billing/payments', { body: { patientId: patient.id, billId, kind: 'PAYMENT', mode: 'UPI', amountMinor, ...extra }, contract: false });
    r = await pay(20000);
    expect(r.status).toBe(201);
    expect(r.body.data.receiptNumber).toBeTruthy();
    r = await pay(100000);
    expect([r.status, r.body.code]).toEqual([422, 'AMOUNT_OVER_BALANCE']);

    // 76,020 paise are due: only one of two payments of 50,000 can go through.
    expect(statuses(await Promise.all([pay(50000), pay(50000)]))).toEqual([201, 422]);

    r = await admin('POST', '/billing/payments', { body: { patientId: patient.id, billId: null, kind: 'DEPOSIT', mode: 'CASH', amountMinor: 30000 } });
    expect(r.status).toBe(201);
    r = await pay(26020, { mode: 'ADVANCE' });
    expect(r.status).toBe(201);
    r = await admin('GET', '/billing/patients/{patientId}/account', { params: { patientId: patient.id } });
    expect(r.body.data).toMatchObject({ billedMinor: 96020, paidMinor: 96020, dueMinor: 0, depositBalanceMinor: 3980 });
    r = await admin('POST', '/billing/payments', { body: { patientId: patient.id, billId, kind: 'REFUND', mode: 'CASH', amountMinor: 1000, note: 'Overcharged' } });
    expect(r.status).toBe(201);

    r = await admin('GET', '/billing/bills/{id}', { params: { id: billId } });
    expect(r.body.data).toMatchObject({ paidMinor: 95020, dueMinor: 1000 });
    r = await admin('GET', '/billing/bills', { query: `patientId=${patient.id}` });
    expect(r.body.meta.total).toBe(1);
    r = await admin('GET', '/billing/payments', { query: `patientId=${patient.id}&sort=-amountMinor` });
    expect(r.body.meta.total).toBe(5);
    r = await admin('GET', '/billing/patients/{patientId}/services', { params: { patientId: patient.id } });
    expect(r.body.meta.total).toBe(2);
    r = await admin('GET', '/billing/collections', { query: `date=${today}` });
    expect(r.status).toBe(200);
    expect(r.body.data.receivedMinor).toBeGreaterThan(0);
  });

  it('books, queues and moves appointments', async () => {
    let r = await admin('POST', '/staff', { body: { fullName: `Dr Flow ${stamp}`, staffType: 'DOCTOR', qualifications: 'MBBS' }, contract: false });
    expect(r.status).toBe(201);
    const doctorId = r.body.data.id as string;
    r = await admin('PUT', '/staff/{id}/schedule', {
      params: { id: doctorId },
      body: { sessions: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '12:00', slotMinutes: 15, room: 'OPD 2' })), version: r.body.data.version },
      contract: false,
    });
    expect(r.status).toBe(200);

    r = await admin('GET', '/appointments/doctors', { query: `date=${tomorrow}` });
    expect(r.body.data.find((d: { id: string }) => d.id === doctorId)).toMatchObject({ slots: 12, booked: 0, onLeave: false });
    r = await admin('GET', '/appointments/slots', { query: `doctorId=${doctorId}&date=${tomorrow}` });
    expect(r.body.data.slots.filter((s: { available: boolean }) => s.available)).toHaveLength(12);

    const [a, b, c] = [await newPatient(), await newPatient(), await newPatient()];
    const book = (patientId: string, time: string | null, date = tomorrow, kind = 'SCHEDULED', contract = false) =>
      admin('POST', '/appointments', { body: { patientId, doctorId, date, time, kind, visitType: 'NEW', reason: 'Fever' }, contract });
    r = await book(a.id, '09:00', tomorrow, 'SCHEDULED', true);
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'BOOKED', time: '09:00', tokenNumber: 1 });
    const first = r.body.data;
    r = await book(b.id, '09:00');
    expect([r.status, r.body.code]).toEqual([422, 'SLOT_TAKEN']);
    r = await book(a.id, '10:00');
    expect([r.status, r.body.code]).toEqual([422, 'ALREADY_BOOKED']);

    // Two desks, one slot.
    const raced = await Promise.all([book(b.id, '09:15'), book(c.id, '09:15')]);
    expect(statuses(raced)).toEqual([201, 422]);
    const winner = raced.find((x) => x.status === 201)!.body.data;

    const step = (id: string, status: string, version: number, reason?: string) => admin('POST', '/appointments/{id}/status', { params: { id }, body: { status, version, reason } });
    r = await step(first.id, 'CHECKED_IN', first.version);
    expect(r.body.data.checkedInAt).toBeTruthy();
    r = await step(first.id, 'IN_CONSULTATION', r.body.data.version);
    r = await step(first.id, 'COMPLETED', r.body.data.version);
    expect(r.body.data.status).toBe('COMPLETED');

    r = await admin('POST', '/appointments/{id}/reschedule', { params: { id: winner.id }, body: { date: tomorrow, time: '10:00', version: winner.version } });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ time: '10:00', tokenNumber: winner.tokenNumber });
    r = await step(winner.id, 'CANCELLED', r.body.data.version, 'Patient called');
    expect(r.body.data.cancelReason).toBe('Patient called');
    r = await book(winner.patient.id, '10:00');
    expect(r.status).toBe(201);

    r = await book(a.id, null, today, 'WALK_IN', true);
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'CHECKED_IN', time: null, startAt: null });
    r = await admin('GET', '/appointments', { query: `date=${tomorrow}&doctorId=${doctorId}` });
    expect(r.status).toBe(200);
    r = await admin('GET', '/appointments/{id}', { params: { id: first.id } });
    expect(r.body.data.status).toBe('COMPLETED');
  });

  it('runs a consultation from the queue to a bill', async () => {
    let r = await admin('POST', '/staff', { body: { fullName: `Dr Opd ${stamp}`, staffType: 'DOCTOR', qualifications: 'MBBS', registrationNumber: 'MH-1234' }, contract: false });
    const doctorId = r.body.data.id as string;
    r = await admin('PUT', '/staff/{id}/fees', { params: { id: doctorId }, body: { fees: [{ visitType: 'NEW', feeMinor: 70000 }], version: r.body.data.version }, contract: false });
    expect(r.status).toBe(200);
    const patient = await newPatient();
    r = await admin('GET', '/staff/{id}', { params: { id: doctorId }, contract: false });
    r = await admin('PUT', '/staff/{id}/schedule', {
      params: { id: doctorId },
      body: { sessions: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '12:00', slotMinutes: 15, room: null })), version: r.body.data.version },
      contract: false,
    });
    expect(r.status).toBe(200);
    r = await admin('POST', '/appointments', { body: { patientId: patient.id, doctorId, date: today, time: null, kind: 'WALK_IN', visitType: 'NEW', reason: 'Cough' } });
    const appointmentId = r.body.data.id as string;

    r = await admin('POST', '/opd/visits', { body: { appointmentId } });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'IN_PROGRESS', doctorDetails: { registrationNumber: 'MH-1234' } });
    const id = r.body.data.id as string;
    const again = await admin('POST', '/opd/visits', { body: { appointmentId } });
    expect(again.body.data.id).toBe(id);

    const params = { id };
    r = await admin('POST', '/opd/visits/{id}/complete', { params, body: { version: again.body.data.version }, contract: false });
    expect([r.status, r.body.code]).toEqual([422, 'DIAGNOSIS_REQUIRED']);
    r = await admin('PATCH', '/opd/visits/{id}', {
      params,
      body: { complaints: 'Cough', diagnosis: 'Bronchitis', medicines: [{ medicine: 'Paracetamol', dose: '500 mg', frequency: '1-0-1', duration: '5 days' }], orders: [{ serviceId: xray }], version: again.body.data.version },
    });
    expect(r.status).toBe(200);
    // Saving again replaces the lists rather than adding to them.
    r = await admin('PATCH', '/opd/visits/{id}', { params, body: { medicines: [{ medicine: 'Cetirizine', dose: '10 mg', frequency: '0-0-1', duration: '3 days' }], version: r.body.data.version } });
    expect(r.body.data.medicines.map((m: { medicine: string }) => m.medicine)).toEqual(['Cetirizine']);
    expect(r.body.data.orderCount).toBe(1);

    r = await admin('POST', '/opd/visits/{id}/complete', { params, body: { version: r.body.data.version } });
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe('COMPLETED');
    const version = r.body.data.version as number;
    r = await admin('GET', '/appointments/{id}', { params: { id: appointmentId } });
    expect(r.body.data.status).toBe('COMPLETED');
    r = await admin('PATCH', '/opd/visits/{id}', { params, body: { advice: 'Too late', version }, contract: false });
    expect([r.status, r.body.code]).toEqual([422, 'VISIT_COMPLETED']);

    r = await admin('GET', '/opd/visits', { query: `toBill=true&patientId=${patient.id}` });
    expect(r.body.meta.total).toBe(1);
    expect(r.body.data[0]).not.toHaveProperty('diagnosis');
    r = await admin('POST', '/opd/visits/{id}/bill', { params, body: { version } });
    expect(r.status).toBe(201);
    const bill = await admin('GET', '/billing/bills/{id}', { params: { id: r.body.data.billId } });
    // 700.00 fee + 200.00 X-ray + 18% GST on the X-ray.
    expect(bill.body.data).toMatchObject({ status: 'DRAFT', totalMinor: 70000 + 20000 + 3600 });
    const feeLine = bill.body.data.items.find((i: { serviceId: string | null }) => i.serviceId === null);
    // A draft with a fee line can be edited without losing it.
    r = await admin('PATCH', '/billing/bills/{id}', { params: { id: bill.body.data.id }, body: { items: [{ lineId: feeLine.id, quantity: 1 }], version: bill.body.data.version } });
    expect(r.status).toBe(200);
    expect(r.body.data.totalMinor).toBe(70000);
    r = await admin('POST', '/opd/visits/{id}/bill', { params, body: { version: version + 1 }, contract: false });
    expect([r.status, r.body.code]).toEqual([422, 'ALREADY_BILLED']);
  });

  it('records a signed consent and its withdrawal', async () => {
    const patient = await newPatient();
    const params = { id: patient.id };
    const signaturePng = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]).toString('base64');
    const consent = { type: 'PROCEDURE', details: 'Appendectomy', givenBy: 'PATIENT', signerName: 'Flow Patient', witnessName: 'Nurse Joy', language: 'Hindi' };
    let r = await admin('POST', '/patients/{id}/consents', { params, body: consent, contract: false });
    expect([r.status, r.body.code]).toEqual([422, 'SIGNATURE_OR_FORM_REQUIRED']);
    r = await admin('POST', '/patients/{id}/consents', { params, body: { ...consent, signaturePng } });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ hasSignature: true, status: 'GIVEN' });
    const { id: consentId, version } = r.body.data;

    r = await admin('GET', '/patients/{id}/consents/{consentId}/signature', { params: { ...params, consentId }, binary: true });
    expect(r.status).toBe(200);
    expect(r.body.subarray(0, 4).toString('hex')).toBe('89504e47');
    r = await admin('POST', '/patients/{id}/consents/{consentId}/withdraw', { params: { ...params, consentId }, body: { reason: 'Second opinion', version } });
    expect(r.body.data).toMatchObject({ status: 'WITHDRAWN', withdrawnReason: 'Second opinion' });
    r = await admin('GET', '/patients/{id}/consents', { params });
    expect(r.body.data).toHaveLength(1);
  });

  it('shows the patient their own records through a link, until it is switched off', async () => {
    const patient = await newPatient();
    let r = await admin('POST', '/billing/bills', { body: { patientId: patient.id, items: [{ serviceId: consult, quantity: 1 }] } });
    r = await admin('POST', '/billing/bills/{id}/finalise', { params: { id: r.body.data.id }, body: { version: r.body.data.version } });
    r = await admin('POST', '/portal/links', { body: { patientId: patient.id } });
    expect(r.status).toBe(201);
    const { id, token } = r.body.data;

    const visitor = client();
    const last4 = patient.phone.slice(-4);
    expect((await visitor('GET', '/public/portal/me', { contract: false })).status).toBe(401);
    r = await visitor('POST', '/public/portal/verify', { body: { token, dateOfBirth: '1990-05-01', phoneLast4: last4 === '0000' ? '1111' : '0000' }, contract: false });
    expect([r.status, r.body.code]).toEqual([401, 'DETAILS_DO_NOT_MATCH']);
    r = await visitor('POST', '/public/portal/verify', { body: { token, dateOfBirth: '1990-05-01', phoneLast4: last4 } });
    expect(r.status).toBe(200);
    r = await visitor('GET', '/public/portal/me');
    expect(r.status).toBe(200);
    expect(r.body.data.account.dueMinor).toBe(50000);
    expect(r.body.data.bills).toHaveLength(1);

    r = await admin('GET', '/portal/links', { query: `patientId=${patient.id}` });
    expect(r.body.data[0]).toMatchObject({ status: 'ACTIVE', openCount: 1 });
    r = await admin('POST', '/portal/links/{id}/revoke', { params: { id } });
    expect(r.body.data.status).toBe('REVOKED');
    expect((await visitor('GET', '/public/portal/me', { contract: false })).status).toBe(401);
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
