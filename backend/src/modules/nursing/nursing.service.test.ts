import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx, ADMIN_ID } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const real = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: real.diffChanges };
});
vi.mock('../auth/index.ts', () => ({
  usersService: {
    names: vi.fn(async () => new Map([[ADMIN_ID, 'Nurse Mary'], ['nurse-2', 'Nurse Joan']])),
    idsWithPermission: vi.fn(async () => [ADMIN_ID, 'nurse-2']),
  },
}));
vi.mock('../settings/index.ts', () => ({ settingsService: { getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async () => ({ id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
  },
}));
vi.mock('../ipd/index.ts', () => ({
  ipdService: { admissionBrief: vi.fn(async () => ({ id: 'adm-1', admissionNumber: 'IP-1', patientId: 'patient-1', status: 'ADMITTED', wardName: 'Male ward', bedCode: 'M-04' })) },
}));
vi.mock('../beds/index.ts', () => ({
  bedsService: {
    listWards: vi.fn(async () => ({ data: [{ id: 'ward-1', name: 'Male ward', isActive: true }] })),
    listBeds: vi.fn(async () => ({
      data: [
        { code: 'M-04', roomName: 'Room 1', occupant: { admissionId: 'adm-1', patientId: 'patient-1', patientName: 'Asha Rao', uhid: 'MRN-1', admittedAt: '2026-12-05T00:00:00Z' } },
        { code: 'M-05', roomName: 'Room 1', occupant: undefined },
        { code: 'M-06', roomName: 'Room 2', occupant: { admissionId: 'adm-2', patientId: 'patient-2', patientName: 'Ravi Kumar', uhid: 'MRN-2', admittedAt: '2026-12-05T00:00:00Z' } },
      ],
    })),
  },
}));

// 11:30 in India: the morning shift of 6 Dec.
const NOW = new Date('2026-12-06T06:00:00Z');

function handover(overrides: Record<string, unknown> = {}) {
  return {
    id: 'h-1', hospitalId: 'h', branchId: 'b', patientId: 'patient-1', admissionId: 'adm-1',
    shift: 'MORNING', shiftDate: new Date('2026-12-06T00:00:00Z'), wardName: 'Male ward', bedCode: 'M-04',
    situation: 'Day 2 after appendectomy', background: 'No allergies', assessment: 'Stable, pain 3/10', recommendation: 'Watch drain',
    handedById: ADMIN_ID, receivedById: 'nurse-2', acknowledgedAt: null, version: 1,
    createdAt: NOW, updatedAt: NOW, createdBy: ADMIN_ID, updatedBy: ADMIN_ID, ...overrides,
  };
}

function io(overrides: Record<string, unknown> = {}) {
  return {
    id: 'io-1', hospitalId: 'h', branchId: 'b', patientId: 'patient-1', admissionId: 'adm-1', recordedAt: NOW,
    kind: 'INTAKE', route: 'ORAL', volumeMl: 200, note: null, enteredInError: false, errorReason: null, errorAt: null, errorBy: null,
    version: 1, createdAt: NOW, updatedAt: NOW, createdBy: ADMIN_ID, updatedBy: ADMIN_ID, ...overrides,
  };
}

vi.mock('./nursing.repository.ts', () => ({
  nursingRepository: {
    lockAdmission: vi.fn(),
    createHandover: vi.fn(async (data: Record<string, unknown>) => handover(data)),
    findHandover: vi.fn(async () => handover()),
    findHandoverForShift: vi.fn(async () => null),
    updateHandover: vi.fn(async (_id: string, data: Record<string, unknown>) => handover(data)),
    listHandovers: vi.fn(async () => ({ rows: [handover()], total: 1 })),
    latestHandovers: vi.fn(async () => [handover()]),
    pendingFor: vi.fn(async () => [handover()]),
    createIoEntry: vi.fn(async (data: Record<string, unknown>) => io(data)),
    findIoEntry: vi.fn(async () => io()),
    listIoRange: vi.fn(async () => [
      io(),
      io({ id: 'io-2', route: 'IV', volumeMl: 1000 }),
      io({ id: 'io-3', kind: 'OUTPUT', route: 'URINE', volumeMl: 700 }),
      io({ id: 'io-4', kind: 'OUTPUT', route: 'DRAIN', volumeMl: 50 }),
      io({ id: 'io-5', kind: 'OUTPUT', route: 'URINE', volumeMl: 900, enteredInError: true, errorReason: 'Wrong patient' }),
    ]),
    markIoError: vi.fn(async (_id: string, data: Record<string, unknown>) => io({ ...data, enteredInError: true, version: 2 })),
  },
}));

const { nursingService, ioTotals } = await import('./nursing.service.ts');
const { nursingRepository: repo } = await import('./nursing.repository.ts');
const { ipdService } = await import('../ipd/index.ts');
const { auditService } = await import('../../audit/index.ts');

const nurse = makeCtx(['nursing.read', 'nursing.handover.manage', 'nursing.io.chart'], { name: 'Nurse Mary' });
const receiver = makeCtx(['nursing.read', 'nursing.handover.manage'], { id: 'nurse-2', name: 'Nurse Joan' });
const sbar = (overrides: Record<string, unknown> = {}) =>
  ({ receivedById: 'nurse-2', situation: 'Day 2 after appendectomy', background: 'No allergies', assessment: 'Stable', recommendation: 'Watch drain', ...overrides }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('writing a handover', () => {
  it('writes it for the running shift, from the user, under a lock on the admission', async () => {
    const h = await nursingService.createHandover(nurse, 'adm-1', sbar());
    expect(repo.lockAdmission).toHaveBeenCalledWith('adm-1', expect.anything());
    expect(repo.createHandover).toHaveBeenCalledWith(
      expect.objectContaining({ shift: 'MORNING', shiftDate: new Date('2026-12-06T00:00:00Z'), handedById: ADMIN_ID, receivedById: 'nurse-2', wardName: 'Male ward', bedCode: 'M-04' }),
      expect.anything(),
    );
    expect(h.status).toBe('WAITING');
    expect(h.handedBy.name).toBe('Nurse Mary');
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('dates a night shift after midnight to the evening it started', async () => {
    vi.setSystemTime(new Date('2026-12-06T21:00:00Z')); // 02:30 on 7 Dec in India
    await nursingService.createHandover(nurse, 'adm-1', sbar());
    expect(repo.createHandover).toHaveBeenCalledWith(expect.objectContaining({ shift: 'NIGHT', shiftDate: new Date('2026-12-06T00:00:00Z') }), expect.anything());
  });

  it('refuses a shift not yet started, a second handover for one shift, and handing to yourself', async () => {
    await expect(nursingService.createHandover(nurse, 'adm-1', sbar({ shift: 'EVENING' }))).rejects.toMatchObject({ code: 'FUTURE_SHIFT' });
    vi.mocked(repo.findHandoverForShift).mockResolvedValueOnce(handover() as never);
    await expect(nursingService.createHandover(nurse, 'adm-1', sbar())).rejects.toMatchObject({ code: 'HANDOVER_EXISTS' });
    await expect(nursingService.createHandover(nurse, 'adm-1', sbar({ receivedById: ADMIN_ID }))).rejects.toMatchObject({ code: 'SELF_HANDOVER' });
  });

  it('refuses a receiver who cannot take handovers, and a discharged patient', async () => {
    await expect(nursingService.createHandover(nurse, 'adm-1', sbar({ receivedById: 'clerk-1' }))).rejects.toMatchObject({ code: 'RECEIVER_NOT_ALLOWED' });
    vi.mocked(ipdService.admissionBrief).mockResolvedValueOnce({ id: 'adm-1', patientId: 'patient-1', status: 'DISCHARGED' } as never);
    await expect(nursingService.createHandover(nurse, 'adm-1', sbar())).rejects.toMatchObject({ code: 'NOT_ADMITTED' });
  });
});

describe('editing and acknowledging', () => {
  it('lets the writer edit until acknowledged, with the changes audited', async () => {
    await nursingService.updateHandover(nurse, 'h-1', { version: 1, assessment: 'Febrile 38.4' } as never);
    expect(repo.updateHandover).toHaveBeenCalledWith('h-1', expect.objectContaining({ assessment: 'Febrile 38.4' }), 1, expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(
      nurse,
      expect.objectContaining({ action: 'update', patientId: 'patient-1', changes: { assessment: { from: 'Stable, pain 3/10', to: 'Febrile 38.4' } } }),
      expect.anything(),
    );
    vi.mocked(repo.findHandover).mockResolvedValueOnce(handover({ acknowledgedAt: NOW }) as never);
    await expect(nursingService.updateHandover(nurse, 'h-1', { version: 1, assessment: 'x y z' } as never)).rejects.toMatchObject({ code: 'ALREADY_ACKNOWLEDGED' });
  });

  it('refuses an edit by someone else, and a stale version', async () => {
    await expect(nursingService.updateHandover(receiver, 'h-1', { version: 1, assessment: 'x y z' } as never)).rejects.toMatchObject({ status: 403 });
    await expect(nursingService.updateHandover(nurse, 'h-1', { version: 7, assessment: 'x y z' } as never)).rejects.toMatchObject({ status: 409 });
  });

  it('lets only the receiver acknowledge, once', async () => {
    await expect(nursingService.acknowledge(nurse, 'h-1', 1)).rejects.toMatchObject({ status: 403 });
    const h = await nursingService.acknowledge(receiver, 'h-1', 1);
    expect(repo.updateHandover).toHaveBeenCalledWith('h-1', expect.objectContaining({ acknowledgedAt: NOW }), 1, expect.anything());
    expect(h.status).toBe('ACKNOWLEDGED');
    vi.mocked(repo.findHandover).mockResolvedValueOnce(handover({ acknowledgedAt: NOW }) as never);
    await expect(nursingService.acknowledge(receiver, 'h-1', 1)).rejects.toMatchObject({ code: 'ALREADY_ACKNOWLEDGED' });
  });
});

describe('ward handover list', () => {
  it('lists occupied beds with their last handover, and audits each patient', async () => {
    const list = await nursingService.wardHandovers(nurse);
    expect(list.ward).toEqual({ id: 'ward-1', name: 'Male ward' });
    expect(list.shift).toBe('MORNING');
    expect(list.patients.map((p) => [p.bedCode, p.lastHandover?.status ?? null, p.handedOverThisShift])).toEqual([
      ['M-04', 'WAITING', true],
      ['M-06', null, false],
    ]);
    expect(auditService.record).toHaveBeenCalledTimes(2);
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'read', patientId: 'patient-2' }));
  });

  it('refuses an unknown ward', async () => {
    await expect(nursingService.wardHandovers(nurse, 'ward-x')).rejects.toMatchObject({ status: 404 });
  });
});

describe('intake and output', () => {
  it('totals valid entries by route and gives the balance', () => {
    const t = ioTotals([
      { kind: 'INTAKE', route: 'ORAL', volumeMl: 200, enteredInError: false },
      { kind: 'INTAKE', route: 'IV', volumeMl: 1000, enteredInError: false },
      { kind: 'OUTPUT', route: 'URINE', volumeMl: 700, enteredInError: false },
      { kind: 'OUTPUT', route: 'URINE', volumeMl: 900, enteredInError: true },
    ] as never);
    expect(t.intake).toEqual({ ORAL: 200, IV: 1000, TUBE: 0, total: 1200 });
    expect(t.output.total).toBe(700);
    expect(t.balanceMl).toBe(500);
  });

  it('reads one local day, midnight to midnight in the hospital time zone, and audits it', async () => {
    const chart = await nursingService.ioChart(nurse, 'adm-1', '2026-12-06');
    expect(repo.listIoRange).toHaveBeenCalledWith(nurse.user.branchId, 'adm-1', new Date('2026-12-05T18:30:00Z'), new Date('2026-12-06T18:30:00Z'));
    expect(chart.totals).toMatchObject({ balanceMl: 1200 - 750 });
    expect(chart.entries).toHaveLength(5);
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });

  it('defaults to today in the hospital time zone', async () => {
    vi.setSystemTime(new Date('2026-12-06T19:00:00Z')); // 00:30 on 7 Dec in India
    const chart = await nursingService.ioChart(nurse, 'adm-1');
    expect(chart.date).toBe('2026-12-07');
  });

  it('charts an entry for an open admission, not in the future or too long ago', async () => {
    const e = await nursingService.addIoEntry(nurse, 'adm-1', { recordedAt: NOW, kind: 'OUTPUT', route: 'URINE', volumeMl: 300, note: null });
    expect(repo.createIoEntry).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient-1', volumeMl: 300, route: 'URINE' }), expect.anything());
    expect(e.recordedBy).toBe('Nurse Mary');
    await expect(nursingService.addIoEntry(nurse, 'adm-1', { recordedAt: new Date(NOW.getTime() + 3_600_000), kind: 'INTAKE', route: 'ORAL', volumeMl: 100, note: null })).rejects.toMatchObject({ code: 'FUTURE_TIME' });
    await expect(nursingService.addIoEntry(nurse, 'adm-1', { recordedAt: new Date(NOW.getTime() - 49 * 3_600_000), kind: 'INTAKE', route: 'ORAL', volumeMl: 100, note: null })).rejects.toMatchObject({ code: 'TOO_LATE' });
    vi.mocked(ipdService.admissionBrief).mockResolvedValueOnce({ id: 'adm-1', patientId: 'patient-1', status: 'DISCHARGED' } as never);
    await expect(nursingService.addIoEntry(nurse, 'adm-1', { recordedAt: NOW, kind: 'INTAKE', route: 'ORAL', volumeMl: 100, note: null })).rejects.toMatchObject({ code: 'NOT_ADMITTED' });
  });

  it('marks an entry entered in error with a reason, never deletes it', async () => {
    const e = await nursingService.markIoError(nurse, 'adm-1', 'io-1', { version: 1, reason: 'Wrong patient' });
    expect(repo.markIoError).toHaveBeenCalledWith('io-1', expect.objectContaining({ errorReason: 'Wrong patient', errorBy: ADMIN_ID }), 1, expect.anything());
    expect(e.enteredInError).toBe(true);
    vi.mocked(repo.findIoEntry).mockResolvedValueOnce(io({ enteredInError: true }) as never);
    await expect(nursingService.markIoError(nurse, 'adm-1', 'io-1', { version: 1, reason: 'Again' })).rejects.toMatchObject({ code: 'ALREADY_IN_ERROR' });
    await expect(nursingService.markIoError(nurse, 'adm-1', 'io-1', { version: 3, reason: 'Stale' })).rejects.toMatchObject({ status: 409 });
  });
});
