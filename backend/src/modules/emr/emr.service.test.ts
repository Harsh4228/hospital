import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/logger.ts', () => ({ logger: { warn: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Rao']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', gender: 'FEMALE', dateOfBirth: '1980-01-01', deceasedAt: null })),
    allergies: vi.fn(async () => ['Penicillin']),
    listVitals: vi.fn(async () => ({ data: [{ id: 'v1', recordedAt: new Date('2026-12-06T04:00:00Z'), systolic: 120, diastolic: 80, pulse: 72, respiratoryRate: 16, temperatureC: 37, spo2: 98, weightKg: 60 }] })),
  },
}));
vi.mock('../opd/index.ts', () => ({
  opdService: { list: vi.fn(async () => ({ data: [{ id: 'o1', visitNumber: 'OPD-1', status: 'COMPLETED', doctor: { id: 'd', name: 'Dr Rao' }, startedAt: new Date(), completedAt: null }] })) },
}));
vi.mock('../ipd/index.ts', () => ({ ipdService: { listAdmissions: vi.fn(async () => { throw new Error('ipd down'); }) } }));
vi.mock('../lab/index.ts', () => ({
  labService: {
    listOrders: vi.fn(async () => ({ data: [{ id: 'lo1' }] })),
    getOrder: vi.fn(async () => ({
      id: 'lo1',
      orderNumber: 'LAB-1',
      verifiedAt: '2026-12-05T10:00:00Z',
      items: [{ testName: 'CBC', results: [{ parameterName: 'Hb', value: '9.1', unit: 'g/dL', referenceRange: '12-15', flag: 'L' }] }],
    })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function problem(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pr-1',
    hospitalId: 'h',
    branchId: 'b',
    patientId: 'patient-1',
    title: 'Type 2 diabetes',
    icd10Code: 'E11.9',
    onsetDate: new Date('2020-01-01T00:00:00Z'),
    status: 'ACTIVE',
    resolvedDate: null,
    notes: null,
    enteredInError: false,
    errorReason: null,
    errorAt: null,
    errorBy: null,
    version: 2,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: 'doc-1',
    updatedBy: 'doc-1',
    ...overrides,
  };
}

vi.mock('./emr.repository.ts', () => ({
  emrRepository: {
    createProblem: vi.fn(async (data: Record<string, unknown>) => problem({ ...data, version: 1 })),
    findProblem: vi.fn(async () => problem()),
    updateProblem: vi.fn(async (_id: string, data: Record<string, unknown>) => problem({ ...data, version: 3 })),
    listProblems: vi.fn(async () => ({ rows: [problem()], total: 1 })),
    activeProblems: vi.fn(async () => [problem()]),
    repointPatient: vi.fn(),
  },
}));

const { emrService } = await import('./emr.service.ts');
const { emrRepository: repo } = await import('./emr.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { labService } = await import('../lab/index.ts');

const doctor = makeCtx(['emr.read', 'emr.problems.manage']);

beforeEach(() => vi.clearAllMocks());

describe('problem list', () => {
  it('lists and audits the read with the patient', async () => {
    const page = await emrService.listProblems(doctor, 'patient-1', { page: 1, pageSize: 25, search: undefined, status: undefined, sort: undefined });
    expect(page.data[0]).toMatchObject({ title: 'Type 2 diabetes', onsetDate: '2020-01-01', recordedByName: 'Dr Rao' });
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });

  it('adds a problem, upper-cases the code and audits it', async () => {
    const p = await emrService.addProblem(doctor, 'patient-1', { title: 'Hypertension', icd10Code: 'i10', onsetDate: '2024-03-01', status: 'ACTIVE', resolvedDate: null, notes: null });
    expect(repo.createProblem).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient-1', icd10Code: 'I10', resolvedDate: null }), expect.anything());
    expect(p.status).toBe('ACTIVE');
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('resolves with a date and the loaded version', async () => {
    const p = await emrService.updateProblem(doctor, 'patient-1', 'pr-1', { version: 2, title: 'Type 2 diabetes', icd10Code: 'E11.9', onsetDate: '2020-01-01', status: 'RESOLVED', resolvedDate: '2026-12-01', notes: null });
    expect(repo.updateProblem).toHaveBeenCalledWith('pr-1', expect.objectContaining({ status: 'RESOLVED', resolvedDate: new Date('2026-12-01T00:00:00Z') }), 2, expect.anything());
    expect(p.resolvedDate).toBe('2026-12-01');
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ summary: expect.stringContaining('Resolved'), patientId: 'patient-1' }), expect.anything());
  });

  it('refuses a stale version', async () => {
    await expect(
      emrService.updateProblem(doctor, 'patient-1', 'pr-1', { version: 1, title: 'X problem', icd10Code: null, onsetDate: null, status: 'ACTIVE', resolvedDate: null, notes: null }),
    ).rejects.toMatchObject({ code: 'STALE_RECORD' });
    expect(repo.updateProblem).not.toHaveBeenCalled();
  });

  it('marks entered in error with the reason instead of deleting', async () => {
    const p = await emrService.markEnteredInError(doctor, 'patient-1', 'pr-1', 2, 'Wrong patient');
    expect(repo.updateProblem).toHaveBeenCalledWith('pr-1', expect.objectContaining({ enteredInError: true, errorReason: 'Wrong patient', errorBy: doctor.user.id }), 2, expect.anything());
    expect(p.enteredInError).toBe(true);
  });

  it('will not edit an entry marked in error', async () => {
    vi.mocked(repo.findProblem).mockResolvedValueOnce(problem({ enteredInError: true }) as never);
    await expect(
      emrService.updateProblem(doctor, 'patient-1', 'pr-1', { version: 2, title: 'X problem', icd10Code: null, onsetDate: null, status: 'ACTIVE', resolvedDate: null, notes: null }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('clinical summary', () => {
  it('assembles the parts, keeps going when one fails, and audits the read', async () => {
    const s = await emrService.summary(doctor, 'patient-1');
    expect(s.allergies).toEqual(['Penicillin']);
    expect(s.activeProblems).toHaveLength(1);
    expect(s.opdVisits).toHaveLength(1);
    expect(s.admissions).toBeNull();
    expect(s.labResults).toEqual([expect.objectContaining({ testName: 'CBC', parameterName: 'Hb', flag: 'L' })]);
    expect(labService.listOrders).toHaveBeenCalledWith(doctor, expect.objectContaining({ patientId: 'patient-1', status: 'VERIFIED' }));
    expect(s.vitals).toHaveLength(1);
    expect(auditService.record).toHaveBeenCalledWith(doctor, expect.objectContaining({ action: 'read', entity: 'emr_summary', patientId: 'patient-1' }));
  });
});
