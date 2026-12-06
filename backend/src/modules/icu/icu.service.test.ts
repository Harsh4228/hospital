import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['nurse-1', 'Nurse Mary']])) } }));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) } }));
vi.mock('../patients/index.ts', () => ({ patientsService: { brief: vi.fn(async () => ({ id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' })) } }));
vi.mock('../ipd/index.ts', () => ({
  ipdService: { admissionBrief: vi.fn(async () => ({ id: 'adm-1', admissionNumber: 'IP-1', patientId: 'patient-1', status: 'ADMITTED', wardName: 'ICU', bedCode: 'ICU-01' })) },
}));
vi.mock('../beds/index.ts', () => ({
  bedsService: {
    listBeds: vi.fn(async () => ({
      data: [
        { code: 'ICU-01', wardName: 'ICU', occupant: { admissionId: 'adm-1', patientId: 'patient-1', patientName: 'Asha Rao', uhid: 'MRN-1', admittedAt: '2026-12-05T00:00:00Z' } },
        { code: 'ICU-02', wardName: 'ICU', occupant: undefined },
      ],
    })),
  },
}));

const NOW = new Date('2026-12-06T06:00:00Z');

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e-1', hospitalId: 'h', branchId: 'b', patientId: 'patient-1', admissionId: 'adm-1', recordedAt: NOW,
    heartRate: 120, systolic: 100, diastolic: 60, spo2: 91, respRate: 18, temperatureC: null, gcs: 15, urineMl: 40,
    ventMode: null, fio2: null, peep: null, tidalVolumeMl: null, ventRate: null, note: null,
    enteredInError: false, errorReason: null, errorAt: null, errorBy: null, version: 1,
    createdAt: NOW, updatedAt: NOW, createdBy: 'nurse-1', updatedBy: 'nurse-1', ...overrides,
  };
}

vi.mock('./icu.repository.ts', () => ({
  icuRepository: {
    create: vi.fn(async (data: Record<string, unknown>) => entry(data)),
    find: vi.fn(async () => entry()),
    listRange: vi.fn(async () => [entry(), entry({ id: 'e-2', urineMl: 500, enteredInError: true })]),
    latestFor: vi.fn(async () => [entry()]),
    markError: vi.fn(async () => entry({ enteredInError: true, version: 2 })),
  },
}));

const { icuService, meanArterialPressure, flagsFor } = await import('./icu.service.ts');
const { icuRepository: repo } = await import('./icu.repository.ts');
const { ipdService } = await import('../ipd/index.ts');
const { auditService } = await import('../../audit/index.ts');

const nurse = makeCtx(['icu.read', 'icu.chart']);
const input = (o: Record<string, unknown> = {}) => ({ recordedAt: NOW, heartRate: 88, systolic: 120, diastolic: 80, spo2: 97, respRate: 16, temperatureC: 37, gcs: 15, urineMl: 50, ventMode: null, fio2: null, peep: null, tidalVolumeMl: null, ventRate: null, note: null, ...o }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('chart maths', () => {
  it('computes MAP and flags readings outside normal ranges', () => {
    expect(meanArterialPressure(120, 80)).toBe(93);
    expect(meanArterialPressure(null, 80)).toBeNull();
    expect(flagsFor({ heartRate: 120, spo2: 91, gcs: 15, map: 73 })).toEqual({ heartRate: 'HIGH', spo2: 'LOW' });
  });
});

describe('ICU patients and flowsheet', () => {
  it('lists occupied ICU beds with the last entry', async () => {
    const list = await icuService.listPatients(nurse);
    expect(list.totalBeds).toBe(2);
    expect(list.patients).toHaveLength(1);
    expect(list.patients[0]!.lastEntry?.flags).toMatchObject({ heartRate: 'HIGH', spo2: 'LOW' });
  });

  it('totals urine without entries in error, and audits the read', async () => {
    const sheet = await icuService.flowsheet(nurse, 'adm-1', '2026-12-06');
    expect(sheet.entries).toHaveLength(2);
    expect(sheet.totals.urineMl).toBe(40);
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });
});

describe('charting', () => {
  it('records an entry for the admission', async () => {
    const e = await icuService.addEntry(nurse, 'adm-1', input());
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ admissionId: 'adm-1', patientId: 'patient-1', heartRate: 88 }), expect.anything());
    expect(e.map).toBe(93);
  });

  it('refuses a discharged patient, a future time and an old time', async () => {
    vi.mocked(ipdService.admissionBrief).mockResolvedValueOnce({ id: 'adm-1', patientId: 'patient-1', status: 'DISCHARGED' } as never);
    await expect(icuService.addEntry(nurse, 'adm-1', input())).rejects.toMatchObject({ code: 'NOT_ADMITTED' });
    await expect(icuService.addEntry(nurse, 'adm-1', input({ recordedAt: new Date(NOW.getTime() + 3_600_000) }))).rejects.toMatchObject({ code: 'FUTURE_TIME' });
    await expect(icuService.addEntry(nurse, 'adm-1', input({ recordedAt: new Date(NOW.getTime() - 49 * 3_600_000) }))).rejects.toMatchObject({ code: 'TOO_LATE' });
  });

  it('marks an entry in error once, with a version check', async () => {
    await icuService.markError(nurse, 'adm-1', 'e-1', { version: 1, reason: 'Wrong patient' });
    expect(repo.markError).toHaveBeenCalledWith('e-1', expect.objectContaining({ errorReason: 'Wrong patient' }), 1, expect.anything());
    await expect(icuService.markError(nurse, 'adm-1', 'e-1', { version: 7, reason: 'Wrong' })).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.find).mockResolvedValueOnce(entry({ enteredInError: true }) as never);
    await expect(icuService.markError(nurse, 'adm-1', 'e-1', { version: 1, reason: 'Again' })).rejects.toMatchObject({ code: 'ALREADY_IN_ERROR' });
  });
});
