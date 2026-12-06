import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/field-encryption.ts', () => ({ encryptField: vi.fn((v: string) => `enc(${v})`) }));
vi.mock('../settings/index.ts', () => ({ settingsService: { nextId: vi.fn(async () => 'MRT-2026-000001') } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../emergency/index.ts', () => ({
  emergencyService: { getCase: vi.fn(async () => ({ data: { caseNumber: 'ER-1', patientId: 'patient-1', isMlc: true } })) },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', deceasedAt: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [] })),
    markDeceased: vi.fn(),
  },
}));

const NOW = new Date();
const DAY = 86_400_000;

function chamber(overrides: Record<string, unknown> = {}) {
  return { id: 'ch-1', hospitalId: 'h', branchId: 'b', code: 'CH-01', capacity: 1, status: 'FREE', note: null, version: 1, ...overrides };
}

function mcase(overrides: Record<string, unknown> = {}) {
  return {
    id: 'case-1',
    caseNumber: 'MRT-2026-000001',
    patientId: 'patient-1',
    unknownDescription: null,
    timeOfDeath: new Date(NOW.getTime() - 3 * DAY),
    causeOfDeath: null,
    source: 'IPD_DEATH',
    isMlc: false,
    policeStation: null,
    firNumber: null,
    emergencyCaseId: null,
    chamberId: 'ch-1',
    chamber: { id: 'ch-1', code: 'CH-01' },
    admittedAt: new Date(NOW.getTime() - 2.5 * DAY),
    status: 'IN_STORAGE',
    postMortemRequested: false,
    postMortemDone: false,
    releasedAt: null,
    releasedBy: null,
    receiverName: null,
    receiverRelation: null,
    receiverIdType: null,
    receiverIdEncrypted: null,
    receiverIdLast4: null,
    receiverPhone: null,
    witnessName: null,
    policeNocReference: null,
    releaseNote: null,
    certImmediateCause: null,
    certifiedAt: null,
    version: 4,
    ...overrides,
  };
}

vi.mock('./mortuary.repository.ts', () => ({
  mortuaryRepository: {
    lockChamber: vi.fn(),
    listChambers: vi.fn(),
    findChamber: vi.fn(),
    findChamberByCode: vi.fn(async () => null),
    createChamber: vi.fn(),
    updateChamber: vi.fn(),
    createCase: vi.fn(async (data: Record<string, unknown>) => ({ id: 'case-1', chamber: null, admittedAt: new Date(), status: 'IN_STORAGE', version: 1, ...data })),
    findCase: vi.fn(),
    findInStorageForPatient: vi.fn(async () => null),
    updateCase: vi.fn(),
    listCases: vi.fn(),
    repointPatient: vi.fn(),
  },
}));

const { mortuaryRepository: repo } = await import('./mortuary.repository.ts');
const { patientsService } = await import('../patients/index.ts');
const { auditService } = await import('../../audit/index.ts');
const { mortuaryService, daysInStorage } = await import('./mortuary.service.ts');

const ctx = makeCtx(['mortuary.read', 'mortuary.manage', 'mortuary.release']);
const admitInput = {
  patientId: 'patient-1',
  unknownDescription: null,
  timeOfDeath: new Date(NOW.getTime() - DAY),
  causeOfDeath: null,
  source: 'IPD_DEATH' as const,
  isMlc: false,
  policeStation: null,
  firNumber: null,
  emergencyCaseId: null,
  chamberId: 'ch-1',
  postMortemRequested: false,
};
const releaseInput = {
  version: 4,
  receiverName: 'Ravi Rao',
  receiverRelation: 'Son',
  receiverIdType: 'PAN' as const,
  receiverIdNumber: 'ABCDE1234F',
  receiverPhone: '9876543210',
  witnessName: 'Meena',
  releasedAt: new Date(),
  policeNocReference: null,
  note: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findChamber).mockResolvedValue(chamber() as never);
  vi.mocked(repo.findCase).mockResolvedValue(mcase() as never);
  vi.mocked(repo.updateCase).mockImplementation(async (_id, data) => mcase(data as Record<string, unknown>) as never);
});

describe('daysInStorage', () => {
  it('counts whole days', () => {
    expect(daysInStorage(new Date(NOW.getTime() - 2.5 * DAY), NOW)).toBe(2);
  });
});

describe('admit', () => {
  it('occupies the chamber, marks the patient deceased and audits with the patient', async () => {
    const result = await mortuaryService.admit(ctx, admitInput);
    expect(repo.updateChamber).toHaveBeenCalledWith('ch-1', expect.objectContaining({ status: 'OCCUPIED' }), 1, expect.anything());
    expect(patientsService.markDeceased).toHaveBeenCalledWith(ctx, 'patient-1', admitInput.timeOfDeath, expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
    expect(result.caseNumber).toBe('MRT-2026-000001');
  });

  it('refuses a chamber that is not free', async () => {
    vi.mocked(repo.findChamber).mockResolvedValue(chamber({ status: 'OCCUPIED' }) as never);
    await expect(mortuaryService.admit(ctx, admitInput)).rejects.toMatchObject({ code: 'CHAMBER_NOT_FREE' });
  });

  it('refuses a patient already in storage', async () => {
    vi.mocked(repo.findInStorageForPatient).mockResolvedValue(mcase() as never);
    await expect(mortuaryService.admit(ctx, admitInput)).rejects.toMatchObject({ code: 'ALREADY_IN_MORTUARY' });
  });

  it('admits an unknown body without marking any patient', async () => {
    const result = await mortuaryService.admit(ctx, { ...admitInput, patientId: null, unknownDescription: 'Unknown male, about 40', source: 'BROUGHT_DEAD', chamberId: null });
    expect(patientsService.markDeceased).not.toHaveBeenCalled();
    expect(result.patient).toBeNull();
    expect(result.displayName).toBe('Unknown male, about 40');
  });

  it('links an emergency MLC only for the same patient', async () => {
    await expect(mortuaryService.admit(ctx, { ...admitInput, patientId: 'other', emergencyCaseId: 'er-1' })).rejects.toMatchObject({ code: 'CASE_PATIENT_MISMATCH' });
  });
});

describe('release', () => {
  it('frees the chamber, stores the ID encrypted and returns only the last 4', async () => {
    vi.mocked(repo.findChamber).mockResolvedValue(chamber({ status: 'OCCUPIED', version: 2 }) as never);
    const result = await mortuaryService.release(ctx, 'case-1', releaseInput);
    expect(repo.updateChamber).toHaveBeenCalledWith('ch-1', expect.objectContaining({ status: 'FREE' }), 2, expect.anything());
    expect(repo.updateCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({ status: 'RELEASED', receiverIdEncrypted: 'enc(ABCDE1234F)', receiverIdLast4: '234F' }),
      4,
      expect.anything(),
    );
    expect(result.release?.receiverIdLast4).toBe('234F');
    expect(JSON.stringify(result)).not.toContain('ABCDE1234F');
  });

  it('never stores an Aadhaar number', async () => {
    await mortuaryService.release(ctx, 'case-1', { ...releaseInput, receiverIdType: 'AADHAAR', receiverIdNumber: '234567890124' });
    expect(repo.updateCase).toHaveBeenCalledWith('case-1', expect.objectContaining({ receiverIdEncrypted: null, receiverIdLast4: '0124' }), 4, expect.anything());
  });

  it('needs the police NOC for a medico-legal body', async () => {
    vi.mocked(repo.findCase).mockResolvedValue(mcase({ isMlc: true }) as never);
    await expect(mortuaryService.release(ctx, 'case-1', releaseInput)).rejects.toMatchObject({ code: 'POLICE_NOC_REQUIRED' });
  });

  it('waits for a requested post-mortem', async () => {
    vi.mocked(repo.findCase).mockResolvedValue(mcase({ postMortemRequested: true }) as never);
    await expect(mortuaryService.release(ctx, 'case-1', releaseInput)).rejects.toMatchObject({ code: 'POST_MORTEM_PENDING' });
  });

  it('refuses a body already released, and a stale version', async () => {
    vi.mocked(repo.findCase).mockResolvedValue(mcase({ status: 'RELEASED', releasedAt: NOW }) as never);
    await expect(mortuaryService.release(ctx, 'case-1', releaseInput)).rejects.toMatchObject({ code: 'CASE_RELEASED' });
    vi.mocked(repo.findCase).mockResolvedValue(mcase({ version: 5 }) as never);
    await expect(mortuaryService.release(ctx, 'case-1', releaseInput)).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});

describe('chambers', () => {
  it('cannot put an occupied chamber into maintenance', async () => {
    vi.mocked(repo.findChamber).mockResolvedValue(chamber({ status: 'OCCUPIED' }) as never);
    await expect(mortuaryService.updateChamber(ctx, 'ch-1', { version: 1, code: 'CH-01', maintenance: true, note: null })).rejects.toMatchObject({ code: 'CHAMBER_OCCUPIED' });
  });
});
