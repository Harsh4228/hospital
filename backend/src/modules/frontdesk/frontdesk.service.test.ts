import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })), nextId: vi.fn(async () => 'VP-2026-000001') },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-2026-000001', fullName: 'Asha Rao', gender: 'FEMALE', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-2026-000001', fullName: 'Asha Rao' }]])),
  },
}));
vi.mock('../ipd/index.ts', () => ({ ipdService: { openAdmissionId: vi.fn(async () => 'adm-1'), currentLocation: vi.fn(async () => null) } }));
vi.mock('../emergency/index.ts', () => ({ emergencyService: { currentLocation: vi.fn(async () => null) } }));
vi.mock('../appointments/index.ts', () => ({ appointmentsService: { doctors: vi.fn(async () => []), todayFor: vi.fn(async () => []) } }));
vi.mock('../beds/index.ts', () => ({
  bedsService: {
    occupancyCounts: vi.fn(async () => [
      { wardId: 'w2', wardName: 'Male ward', status: 'FREE', count: 3 },
      { wardId: 'w2', wardName: 'Male ward', status: 'OCCUPIED', count: 7 },
      { wardId: 'w1', wardName: 'ICU', status: 'OCCUPIED', count: 4 },
      { wardId: 'w1', wardName: 'ICU', status: 'CLEANING', count: 1 },
    ]),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function pass(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pass-1',
    hospitalId: 'h',
    branchId: 'b',
    passNumber: 'VP-2026-000001',
    kind: 'VISITOR',
    patientId: 'patient-1',
    admissionId: 'adm-1',
    visitorName: 'Ravi Rao',
    relation: 'Son',
    visitorPhone: null,
    status: 'ISSUED',
    validFrom: NOW,
    validUntil: new Date(NOW.getTime() + 4 * 3_600_000),
    checkedInAt: null,
    checkedOutAt: null,
    cancelledAt: null,
    cancelReason: null,
    note: null,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: null,
    updatedBy: null,
    version: 1,
    ...overrides,
  };
}

vi.mock('./frontdesk.repository.ts', () => ({
  frontdeskRepository: {
    lockPatient: vi.fn(),
    countLive: vi.fn(async () => 0),
    countInside: vi.fn(async () => 2),
    create: vi.fn(async (data: Record<string, unknown>) => pass(data)),
    find: vi.fn(async () => pass()),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => pass(data)),
    list: vi.fn(async () => ({ rows: [], total: 0 })),
  },
}));

const { frontdeskService } = await import('./frontdesk.service.ts');
const { frontdeskRepository: repo } = await import('./frontdesk.repository.ts');
const { ipdService } = await import('../ipd/index.ts');
const { patientsService } = await import('../patients/index.ts');
const { auditService } = await import('../../audit/index.ts');

const desk = makeCtx(['frontdesk.enquiry.read', 'frontdesk.visitors.manage']);
const input = (overrides: Record<string, unknown> = {}) =>
  ({ patientId: 'patient-1', kind: 'VISITOR', visitorName: 'Ravi Rao', relation: 'Son', visitorPhone: null, validHours: 4, note: null, ...overrides }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('enquiry', () => {
  it('counts beds by ward without any patient detail', async () => {
    const beds = await frontdeskService.bedAvailability(desk);
    expect(beds.wards.map((w) => [w.wardName, w.free, w.cleaning, w.total])).toEqual([
      ['ICU', 0, 1, 5],
      ['Male ward', 3, 0, 10],
    ]);
    expect(beds.totals).toEqual({ free: 3, total: 15 });
  });

  it('audits a patient location lookup as a read of the record', async () => {
    await frontdeskService.patientLocation(desk, 'patient-1');
    expect(auditService.record).toHaveBeenCalledWith(desk, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});

describe('issuing a pass', () => {
  it('issues a numbered pass for an admitted patient, under a lock on the patient', async () => {
    const issued = await frontdeskService.issuePass(desk, input());
    expect(repo.lockPatient).toHaveBeenCalledWith('patient-1', expect.anything());
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ passNumber: 'VP-2026-000001', admissionId: 'adm-1', validUntil: new Date(NOW.getTime() + 4 * 3_600_000) }), expect.anything());
    expect(issued.status).toBe('ISSUED');
  });

  it('gives an attendant a day by default', async () => {
    await frontdeskService.issuePass(desk, input({ kind: 'ATTENDANT', validHours: undefined }));
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ validUntil: new Date(NOW.getTime() + 24 * 3_600_000) }), expect.anything());
    // Hours typed in are kept, even 4 for an attendant.
    await frontdeskService.issuePass(desk, input({ kind: 'ATTENDANT', validHours: 4 }));
    expect(repo.create).toHaveBeenLastCalledWith(expect.objectContaining({ validUntil: new Date(NOW.getTime() + 4 * 3_600_000) }), expect.anything());
  });

  it('refuses a patient who is not admitted, or has died', async () => {
    vi.mocked(ipdService.openAdmissionId).mockResolvedValueOnce(null as never);
    await expect(frontdeskService.issuePass(desk, input())).rejects.toMatchObject({ code: 'NOT_ADMITTED' });
    vi.mocked(patientsService.brief).mockResolvedValueOnce({ id: 'patient-1', mrn: 'M', fullName: 'Asha Rao', deceasedAt: NOW } as never);
    await expect(frontdeskService.issuePass(desk, input())).rejects.toMatchObject({ code: 'PATIENT_DECEASED' });
  });

  it('allows two visitors and one attendant at a time', async () => {
    vi.mocked(repo.countLive).mockResolvedValueOnce(2);
    await expect(frontdeskService.issuePass(desk, input())).rejects.toMatchObject({ code: 'PASS_LIMIT' });
    vi.mocked(repo.countLive).mockResolvedValueOnce(1);
    await expect(frontdeskService.issuePass(desk, input({ kind: 'ATTENDANT' }))).rejects.toMatchObject({ code: 'PASS_LIMIT' });
  });
});

describe('at the ward door', () => {
  it('checks a visitor in and out', async () => {
    await frontdeskService.checkIn(desk, 'pass-1', 1);
    expect(repo.update).toHaveBeenCalledWith('pass-1', expect.objectContaining({ status: 'CHECKED_IN', checkedInAt: NOW }), 1, expect.anything());
    vi.mocked(repo.find).mockResolvedValueOnce(pass({ status: 'CHECKED_IN' }) as never);
    await frontdeskService.checkOut(desk, 'pass-1', 1);
    expect(repo.update).toHaveBeenCalledWith('pass-1', expect.objectContaining({ status: 'CHECKED_OUT', checkedOutAt: NOW }), 1, expect.anything());
  });

  it('refuses an expired pass, and cancelling one already used', async () => {
    vi.mocked(repo.find).mockResolvedValueOnce(pass({ validUntil: new Date(NOW.getTime() - 1) }) as never);
    await expect(frontdeskService.checkIn(desk, 'pass-1', 1)).rejects.toMatchObject({ code: 'PASS_EXPIRED' });
    vi.mocked(repo.find).mockResolvedValueOnce(pass({ status: 'CHECKED_IN' }) as never);
    await expect(frontdeskService.cancel(desk, 'pass-1', 1, 'Left early')).rejects.toMatchObject({ code: 'INVALID_STATUS_CHANGE' });
  });

  it('refuses a stale version', async () => {
    await expect(frontdeskService.checkIn(desk, 'pass-1', 9)).rejects.toMatchObject({ status: 409 });
  });
});
