import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../settings/index.ts', () => ({ settingsService: { nextId: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('./patients.repository.ts', () => ({
  patientsRepository: {
    findPatient: vi.fn(),
    findProfile: vi.fn(),
    findMerged: vi.fn(async () => null),
    allergiesOf: vi.fn(async () => []),
    updateAllergy: vi.fn(),
    moveAllergy: vi.fn(),
    repointRecords: vi.fn(),
    update: vi.fn(async (id: string) => ({ id })),
  },
}));

const { patientsService } = await import('./patients.service.ts');
const { patientsRepository: repo } = await import('./patients.repository.ts');
const { publish } = await import('../../common/events.ts');
const { auditService } = await import('../../audit/index.ts');
const { registerPatientBody, mergePatientsBody } = await import('./patients.schemas.ts');

const ctx = makeCtx(['patients.merge']);

const person = (id: string, mrn: string, extra: Record<string, unknown> = {}) => ({
  id,
  mrn,
  version: 2,
  fullName: 'Ravi Kumar',
  email: null,
  alternatePhone: null,
  addressLine1: null,
  city: null,
  state: null,
  postalCode: null,
  bloodGroup: null,
  abhaNumber: null,
  abhaAddress: null,
  photoKey: null,
  insurerName: null,
  insurancePolicyNumber: null,
  idProofType: null,
  idProofNumberEncrypted: null,
  idProofLast4: null,
  idProofHash: null,
  ...extra,
});

const input = { keepPatientId: 'k1', mergePatientId: 'm1', reason: 'Registered twice', confirmMrn: 'MRN-2', keepVersion: 2, mergeVersion: 2 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findPatient).mockImplementation((async (_h: string, id: string) =>
    id === 'k1' ? person('k1', 'MRN-1') : id === 'm1' ? person('m1', 'MRN-2', { bloodGroup: 'O_POS', email: 'r@x.in' }) : null) as never);
  vi.mocked(repo.findProfile).mockResolvedValue({ ...person('k1', 'MRN-1'), allergies: [], historyItems: [], vitals: [], dateOfBirth: new Date('1990-01-01'), createdAt: new Date(), updatedAt: new Date() } as never);
});

describe('merging patients', () => {
  it('moves records, fills gaps, marks the duplicate merged and publishes the event', async () => {
    vi.mocked(repo.allergiesOf).mockImplementation((async (id: string) =>
      id === 'k1' ? [{ id: 'a1', allergen: 'Penicillin' }] : [{ id: 'a2', allergen: 'penicillin' }, { id: 'a3', allergen: 'Peanuts' }]) as never);

    await patientsService.merge(ctx, input);

    expect(repo.repointRecords).toHaveBeenCalledWith('m1', 'k1', tx);
    // The same allergen is not doubled; a new one moves across.
    expect(repo.updateAllergy).toHaveBeenCalledWith('a2', expect.objectContaining({ deletedAt: expect.any(Date) }), tx);
    expect(repo.moveAllergy).toHaveBeenCalledWith('a3', 'k1', tx);
    expect(repo.update).toHaveBeenCalledWith('k1', expect.objectContaining({ bloodGroup: 'O_POS', email: 'r@x.in' }), tx, 2);
    expect(repo.update).toHaveBeenCalledWith('m1', expect.objectContaining({ mergedIntoId: 'k1', deletedAt: expect.any(Date) }), tx, 2);
    expect(publish).toHaveBeenCalledWith(ctx, expect.objectContaining({ name: 'PatientsMerged', keptPatientId: 'k1', mergedPatientId: 'm1' }), tx);
    expect(auditService.record).toHaveBeenCalledTimes(2);
  });

  it('refuses when the typed MRN is not the one being merged', async () => {
    await expect(patientsService.merge(ctx, { ...input, confirmMrn: 'MRN-1' })).rejects.toMatchObject({ code: 'MRN_MISMATCH' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('refuses a stale version', async () => {
    await expect(patientsService.merge(ctx, { ...input, mergeVersion: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('refuses a patient merged into itself', () => {
    expect(mergePatientsBody.safeParse({ ...input, mergePatientId: 'k1', keepPatientId: 'k1' }).success).toBe(false);
  });
});

describe('patient category', () => {
  const base = { firstName: 'Asha', gender: 'FEMALE', phone: '9876543210', ageYears: 40 };

  it('needs the card number for scheme patients', () => {
    const result = registerPatientBody.safeParse({ ...base, category: 'PMJAY' });
    expect(result.success).toBe(false);
    expect(registerPatientBody.safeParse({ ...base, category: 'PMJAY', categoryCardNumber: 'PMJ123456' }).success).toBe(true);
  });

  it('needs the company for corporate patients', () => {
    expect(registerPatientBody.safeParse({ ...base, category: 'CORPORATE' }).success).toBe(false);
    expect(registerPatientBody.safeParse({ ...base, category: 'CORPORATE', corporateName: 'Tata Motors' }).success).toBe(true);
  });

  it('accepts an ABHA number with dashes and rejects a short one', () => {
    const ok = registerPatientBody.parse({ ...base, abhaNumber: '12-3456-7890-1234', abhaAddress: 'Asha.K@abdm' });
    expect(ok.abhaNumber).toBe('12345678901234');
    expect(ok.abhaAddress).toBe('asha.k@abdm');
    expect(registerPatientBody.safeParse({ ...base, abhaNumber: '1234' }).success).toBe(false);
  });
});
