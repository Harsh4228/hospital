import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City Hospital', timezone: 'Asia/Kolkata' })) } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['nurse-1', 'Meena Nurse']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', gender: 'FEMALE', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [{ id: 'patient-1' }] })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');
const d = (day: string) => new Date(`${day}T00:00:00Z`);
const base = { hospitalId: 'h', branchId: 'b', enteredInError: false, errorReason: null, errorAt: null, errorBy: null, version: 1, createdAt: NOW, updatedAt: NOW, createdBy: null, updatedBy: null };

function pregnancy(overrides: Record<string, unknown> = {}) {
  return { id: 'preg-1', patientId: 'patient-1', lmp: d('2026-06-01'), edd: d('2027-03-08'), gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: [], status: 'ONGOING', endedOn: null, outcomeNote: null, note: null, visits: [], ...base, ...overrides };
}
function visit(overrides: Record<string, unknown> = {}) {
  return { id: 'visit-1', pregnancyId: 'preg-1', patientId: 'patient-1', visitDate: d('2026-12-01'), bpSystolic: 120, bpDiastolic: 80, weightKg: '60.5', fundalHeightCm: 26, fetalHeartRate: 140, presentation: 'CEPHALIC', oedema: 'NONE', note: null, ...base, ...overrides };
}
function dialysis(overrides: Record<string, unknown> = {}) {
  return { id: 'dia-1', patientId: 'patient-1', sessionDate: d('2026-12-06'), machine: 'M1', accessType: 'AV_FISTULA', preWeightKg: '72.4', postWeightKg: '70.1', preBpSystolic: null, preBpDiastolic: null, postBpSystolic: null, postBpDiastolic: null, ufGoalMl: 2500, ufRemovedMl: 2300, durationMinutes: 240, heparinUnits: 5000, complications: null, nurseId: 'nurse-1', note: null, ...base, ...overrides };
}
function plan(overrides: Record<string, unknown> = {}) {
  return { id: 'plan-1', patientId: 'patient-1', diagnosis: 'Frozen shoulder', goals: 'Full range', frequency: '3 a week', plannedSessions: 10, startDate: d('2026-12-01'), status: 'ACTIVE', note: null, sessions: [], ...base, ...overrides };
}

vi.mock('./specialty.repository.ts', () => ({
  specialtyRepository: {
    lockPatient: vi.fn(),
    createPregnancy: vi.fn(async (data: Record<string, unknown>) => pregnancy(data)),
    findPregnancy: vi.fn(async () => pregnancy()),
    findOngoingPregnancy: vi.fn(async () => null),
    updatePregnancy: vi.fn(async (_id: string, data: Record<string, unknown>) => pregnancy(data)),
    markPregnancyError: vi.fn(async () => pregnancy({ enteredInError: true })),
    listPregnancies: vi.fn(async () => ({ rows: [], total: 0 })),
    createVisit: vi.fn(async () => visit()),
    findVisit: vi.fn(async () => visit()),
    markVisitError: vi.fn(),
    createDialysis: vi.fn(async (data: Record<string, unknown>) => dialysis(data)),
    findDialysis: vi.fn(async () => dialysis()),
    markDialysisError: vi.fn(async () => dialysis({ enteredInError: true })),
    listDialysis: vi.fn(async () => ({ rows: [], total: 0 })),
    createPlan: vi.fn(async (data: Record<string, unknown>) => plan(data)),
    findPlan: vi.fn(async () => plan()),
    updatePlan: vi.fn(async (_id: string, data: Record<string, unknown>) => plan(data)),
    markPlanError: vi.fn(),
    listPlans: vi.fn(async () => ({ rows: [], total: 0 })),
    createSession: vi.fn(async () => ({ id: 'ses-1' })),
    findSession: vi.fn(),
    markSessionError: vi.fn(),
  },
}));

const { specialtyService, eddFromLmp, gestationalAge, isHighBp, weightLoss } = await import('./specialty.service.ts');
const { specialtyRepository: repo } = await import('./specialty.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { patientsService } = await import('../patients/index.ts');

const staff = makeCtx(['specialty.read', 'specialty.manage']);
const preg = { patientId: 'patient-1', lmp: '2026-06-01', edd: null as string | null, gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: [] as never[], note: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('rules', () => {
  it('dates a pregnancy by Naegele and works out gestational age from the EDD', () => {
    expect(eddFromLmp('2026-06-01')).toBe('2027-03-08');
    expect(gestationalAge('2027-03-08', '2026-12-06')).toEqual({ weeks: 26, days: 6, totalDays: 188 });
    expect(gestationalAge('2027-03-08', '2026-05-01')).toBeNull();
  });

  it('flags BP of 140/90 or above, on either number', () => {
    expect(isHighBp(140, 80)).toBe(true);
    expect(isHighBp(130, 90)).toBe(true);
    expect(isHighBp(139, 89)).toBe(false);
    expect(isHighBp(null, null)).toBe(false);
  });

  it('works out dialysis weight loss to 0.1 kg', () => {
    expect(weightLoss(72.4, 70.1)).toBe(2.3);
    expect(weightLoss(72.4, null)).toBeNull();
  });
});

describe('antenatal care', () => {
  it('opens a pregnancy with the EDD from the LMP, audited with the patient', async () => {
    const p = await specialtyService.createPregnancy(staff, preg);
    expect(vi.mocked(repo.createPregnancy).mock.calls[0]![0]).toMatchObject({ edd: d('2027-03-08'), branchId: staff.user.branchId });
    expect(p.eddCorrected).toBe(false);
    expect(p.gestationToday).toMatchObject({ weeks: 26 });
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ action: 'create', patientId: 'patient-1' });
  });

  it('keeps an EDD corrected by scan', async () => {
    const p = await specialtyService.createPregnancy(staff, { ...preg, edd: '2027-03-15' });
    expect(p.eddCorrected).toBe(true);
  });

  it('refuses a second ongoing pregnancy, a male patient, and impossible counts', async () => {
    vi.mocked(repo.findOngoingPregnancy).mockResolvedValueOnce(pregnancy() as never);
    await expect(specialtyService.createPregnancy(staff, preg)).rejects.toMatchObject({ code: 'PREGNANCY_ONGOING' });
    vi.mocked(patientsService.brief).mockResolvedValueOnce({ id: 'patient-1', mrn: 'M', fullName: 'X', gender: 'MALE', deceasedAt: null } as never);
    await expect(specialtyService.createPregnancy(staff, preg)).rejects.toMatchObject({ code: 'NOT_FEMALE' });
    await expect(specialtyService.createPregnancy(staff, { ...preg, gravida: 1, para: 1 })).rejects.toMatchObject({ code: 'OBSTETRIC_COUNTS' });
    await expect(specialtyService.createPregnancy(staff, { ...preg, lmp: '2026-12-10' })).rejects.toMatchObject({ code: 'INVALID_DATE' });
  });

  it('flags a high-BP visit and computes its gestational age', async () => {
    vi.mocked(repo.findPregnancy).mockResolvedValue(pregnancy({ visits: [visit({ bpSystolic: 150, bpDiastolic: 95 })] }) as never);
    const p = await specialtyService.addVisit(staff, 'preg-1', { visitDate: '2026-12-01', bpSystolic: 150, bpDiastolic: 95, weightKg: 60, fundalHeightCm: 26, fetalHeartRate: 140, presentation: 'CEPHALIC', oedema: 'NONE', note: null });
    expect(p.visits[0]).toMatchObject({ highBp: true, gestation: { weeks: 26, days: 1 } });
    expect(p.highBpVisits).toBe(1);
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ entity: 'anc_visit', patientId: 'patient-1' });
    vi.mocked(repo.findPregnancy).mockReset();
  });

  it('refuses a visit on a delivered pregnancy', async () => {
    vi.mocked(repo.findPregnancy).mockResolvedValueOnce(pregnancy({ status: 'DELIVERED' }) as never);
    await expect(specialtyService.addVisit(staff, 'preg-1', { visitDate: '2026-12-01', bpSystolic: null, bpDiastolic: null, weightKg: null, fundalHeightCm: null, fetalHeartRate: null, presentation: null, oedema: null, note: null })).rejects.toMatchObject({ code: 'PREGNANCY_ENDED' });
  });

  it('marks delivered with today as the end date by default', async () => {
    vi.mocked(repo.findPregnancy).mockResolvedValueOnce(pregnancy() as never);
    await specialtyService.updatePregnancy(staff, 'preg-1', { version: 1, edd: '2027-03-08', gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: [], note: null, status: 'DELIVERED', endedOn: null, outcomeNote: 'Live boy' });
    expect(vi.mocked(repo.updatePregnancy).mock.calls[0]![1]).toMatchObject({ status: 'DELIVERED', endedOn: d('2026-12-06'), outcomeNote: 'Live boy' });
  });

  it('refuses a stale save and marks a visit entered in error once', async () => {
    vi.mocked(repo.findPregnancy).mockResolvedValue(pregnancy({ version: 3 }) as never);
    await expect(specialtyService.updatePregnancy(staff, 'preg-1', { version: 2, edd: '2027-03-08', gravida: 2, para: 1, living: 1, abortions: 0, riskFlags: [], note: null, status: 'ONGOING', endedOn: null, outcomeNote: null })).rejects.toMatchObject({ code: 'STALE_RECORD' });
    await specialtyService.markVisitError(staff, 'preg-1', 'visit-1', { version: 1, reason: 'Wrong patient' });
    expect(repo.markVisitError).toHaveBeenCalledWith('visit-1', expect.objectContaining({ errorReason: 'Wrong patient' }), 1, expect.anything());
    vi.mocked(repo.findVisit).mockResolvedValueOnce(visit({ enteredInError: true }) as never);
    await expect(specialtyService.markVisitError(staff, 'preg-1', 'visit-1', { version: 1, reason: 'Again' })).rejects.toMatchObject({ code: 'ALREADY_IN_ERROR' });
    vi.mocked(repo.findPregnancy).mockReset();
  });

  it('audits a read of a patient’s antenatal records', async () => {
    await specialtyService.listPregnancies(staff, { page: 1, pageSize: 25, patientId: 'patient-1', search: undefined, status: undefined, sort: undefined });
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ action: 'read', patientId: 'patient-1' });
  });
});

describe('dialysis', () => {
  const input = { patientId: 'patient-1', sessionDate: '2026-12-06', machine: 'M1', accessType: 'AV_FISTULA', preWeightKg: 72.4, postWeightKg: 70.1, preBpSystolic: null, preBpDiastolic: null, postBpSystolic: null, postBpDiastolic: null, ufGoalMl: 2500, ufRemovedMl: 2300, durationMinutes: 240, heparinUnits: 5000, complications: null, nurseId: null, note: null } as const;

  it('records a session under the current nurse with the weight loss', async () => {
    const s = await specialtyService.createDialysis(staff, input);
    expect(vi.mocked(repo.createDialysis).mock.calls[0]![0]).toMatchObject({ nurseId: staff.user.id, sessionDate: d('2026-12-06') });
    expect(s.weightLossKg).toBe(2.3);
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ entity: 'dialysis_session', patientId: 'patient-1' });
  });

  it('refuses a deceased patient and a future date', async () => {
    vi.mocked(patientsService.brief).mockResolvedValueOnce({ id: 'patient-1', mrn: 'M', fullName: 'X', gender: 'FEMALE', deceasedAt: NOW } as never);
    await expect(specialtyService.createDialysis(staff, input)).rejects.toMatchObject({ code: 'PATIENT_DECEASED' });
    await expect(specialtyService.createDialysis(staff, { ...input, sessionDate: '2026-12-08' })).rejects.toMatchObject({ code: 'INVALID_DATE' });
  });

  it('marks a session entered in error, never deleting it', async () => {
    const s = await specialtyService.markDialysisError(staff, 'dia-1', { version: 1, reason: 'Duplicate entry' });
    expect(s.enteredInError).toBe(true);
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ changes: { enteredInError: { from: false, to: true } } });
  });
});

describe('physiotherapy', () => {
  it('counts valid sessions done of planned', async () => {
    vi.mocked(repo.findPlan).mockResolvedValue(plan({ sessions: [{ ...base, id: 's1', sessionDate: d('2026-12-02'), modalities: 'TENS', exercises: null, painBefore: 6, painAfter: 4, note: null }, { ...base, id: 's2', enteredInError: true, sessionDate: d('2026-12-03'), modalities: 'TENS', exercises: null, painBefore: 6, painAfter: 4, note: null }] }) as never);
    const p = await specialtyService.addSession(staff, 'plan-1', { sessionDate: '2026-12-05', modalities: 'TENS', exercises: null, painBefore: 6, painAfter: 3, note: null });
    expect(p.sessionsDone).toBe(1);
    expect(vi.mocked(auditService.record).mock.calls[0]![1]).toMatchObject({ entity: 'physio_session', summary: expect.stringContaining('session 2 of 10') });
    vi.mocked(repo.findPlan).mockReset();
  });

  it('refuses a session on a completed plan or before it started', async () => {
    vi.mocked(repo.findPlan).mockResolvedValueOnce(plan({ status: 'COMPLETED' }) as never);
    await expect(specialtyService.addSession(staff, 'plan-1', { sessionDate: '2026-12-05', modalities: 'TENS', exercises: null, painBefore: null, painAfter: null, note: null })).rejects.toMatchObject({ code: 'PLAN_CLOSED' });
    vi.mocked(repo.findPlan).mockResolvedValueOnce(plan() as never);
    await expect(specialtyService.addSession(staff, 'plan-1', { sessionDate: '2026-11-20', modalities: 'TENS', exercises: null, painBefore: null, painAfter: null, note: null })).rejects.toMatchObject({ code: 'INVALID_DATE' });
  });
});
