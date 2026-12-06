import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { nextId: vi.fn(async () => 'MLC-2026-000001'), getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['u1', 'Dr Rao']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [{ id: 'patient-1' }] })),
  },
}));
vi.mock('./emergency.repository.ts', () => ({
  emergencyRepository: {
    findCaseById: vi.fn(async () => ({ id: 'case-1', caseNumber: 'ER-000001', patientId: 'patient-1' })),
    caseNumbers: vi.fn(async () => new Map([['case-1', 'ER-000001']])),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function mlcRow(over: Record<string, unknown> = {}) {
  return {
    id: 'mlc-1', hospitalId: 'h', branchId: 'b', mlcNumber: 'MLC-2026-000001', caseId: 'case-1', patientId: 'patient-1',
    type: 'ASSAULT', reason: 'Stab wound', injuryDescription: null, broughtByName: null, broughtByRelation: null, broughtByPhone: null,
    markedAt: NOW, markedBy: 'u1', enteredInError: false, errorReason: null, errorAt: null, errorBy: null, version: 1,
    createdAt: NOW, updatedAt: NOW, createdBy: 'u1', updatedBy: 'u1', intimations: [], ...over,
  };
}

function intimation(over: Record<string, unknown> = {}) {
  return { id: 'int-1', mlcId: 'mlc-1', policeStation: 'Sector 5', officerName: null, officerBadge: null, intimatedAt: NOW, mode: 'PHONE', referenceNumber: null, version: 1, ...over };
}

vi.mock('./mlc.repository.ts', () => ({
  mlcRepository: {
    findByCase: vi.fn(async () => null),
    create: vi.fn(async (data: Record<string, unknown>) => mlcRow(data)),
    update: vi.fn(async (_id: string, data: Record<string, unknown>) => mlcRow(data)),
    addIntimation: vi.fn(async (data: Record<string, unknown>) => intimation(data)),
    findIntimation: vi.fn(async () => intimation()),
    updateIntimation: vi.fn(async (_id: string, data: Record<string, unknown>) => intimation(data)),
    register: vi.fn(async () => ({ rows: [mlcRow({ intimations: [intimation()] })], total: 1 })),
  },
}));

const { mlcService } = await import('./mlc.service.ts');
const { mlcRepository: repo } = await import('./mlc.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const doctor = makeCtx(['emergency.mlc.read', 'emergency.mlc.manage']);
const markInput = { type: 'ASSAULT', reason: 'Stab wound', injuryDescription: null, broughtByName: 'Ravi', broughtByRelation: 'Brother', broughtByPhone: null } as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('marking a case medico-legal', () => {
  it('numbers the MLC and audits it against the patient', async () => {
    const m = await mlcService.mark(doctor, 'case-1', markInput);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ mlcNumber: 'MLC-2026-000001', caseId: 'case-1', patientId: 'patient-1', markedBy: doctor.user.id }), expect.anything());
    expect(m.caseNumber).toBe('ER-000001');
    expect(m.policeIntimated).toBe(false);
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('refuses a second MLC for the same case', async () => {
    vi.mocked(repo.findByCase).mockResolvedValueOnce(mlcRow() as never);
    await expect(mlcService.mark(doctor, 'case-1', markInput)).rejects.toMatchObject({ code: 'ALREADY_MLC' });
  });

  it('is never removed, only marked in error once', async () => {
    vi.mocked(repo.findByCase).mockResolvedValueOnce(mlcRow() as never);
    await mlcService.markError(doctor, 'case-1', { version: 1, reason: 'Wrong case' });
    expect(repo.update).toHaveBeenCalledWith('mlc-1', expect.objectContaining({ enteredInError: true, errorReason: 'Wrong case' }), 1, expect.anything());
    vi.mocked(repo.findByCase).mockResolvedValueOnce(mlcRow({ enteredInError: true }) as never);
    await expect(mlcService.markError(doctor, 'case-1', { version: 1, reason: 'Again' })).rejects.toMatchObject({ code: 'MLC_IN_ERROR' });
  });

  it('refuses a stale version', async () => {
    vi.mocked(repo.findByCase).mockResolvedValueOnce(mlcRow() as never);
    await expect(mlcService.update(doctor, 'case-1', { version: 5, injuryDescription: 'x', broughtByName: null, broughtByRelation: null, broughtByPhone: null })).rejects.toMatchObject({ status: 409 });
  });
});

describe('police intimation', () => {
  it('records an intimation and later the FIR number', async () => {
    vi.mocked(repo.findByCase).mockResolvedValue(mlcRow() as never);
    const i = await mlcService.addIntimation(doctor, 'case-1', { policeStation: 'Sector 5', officerName: null, officerBadge: null, intimatedAt: NOW, mode: 'PHONE', referenceNumber: null });
    expect(i.policeStation).toBe('Sector 5');
    const updated = await mlcService.setReference(doctor, 'case-1', 'int-1', { version: 1, referenceNumber: 'FIR 221/2026' });
    expect(updated.referenceNumber).toBe('FIR 221/2026');
  });

  it('refuses a time in the future', async () => {
    await expect(
      mlcService.addIntimation(doctor, 'case-1', { policeStation: 'Sector 5', officerName: null, officerBadge: null, intimatedAt: new Date(NOW.getTime() + 3_600_000), mode: 'PHONE', referenceNumber: null }),
    ).rejects.toMatchObject({ code: 'FUTURE_TIME' });
  });
});

describe('register', () => {
  it('lists MLCs with case numbers and audits the read', async () => {
    const page = await mlcService.register(doctor, { page: 1, pageSize: 25, search: 'Asha', includeErrors: false, from: '2026-12-01', to: '2026-12-06' } as never);
    expect(page.data[0]).toMatchObject({ caseNumber: 'ER-000001', policeIntimated: true });
    expect(repo.register).toHaveBeenCalledWith(doctor.user.branchId, expect.anything(), expect.objectContaining({ start: expect.any(Date), end: expect.any(Date) }), ['patient-1']);
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'read', entity: 'emergency_mlc' }));
  });
});
