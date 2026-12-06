import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('../settings/index.ts', () => ({ settingsService: { nextId: vi.fn(async () => 'MRN-2026-000042') } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('./patients.repository.ts', () => ({
  patientsRepository: {
    findPossibleDuplicates: vi.fn(),
    create: vi.fn(),
    findProfile: vi.fn(),
    findPatient: vi.fn(),
    update: vi.fn(),
    createAllergies: vi.fn(),
    updateAllergy: vi.fn(),
    createHistoryItems: vi.fn(),
    updateHistoryItem: vi.fn(),
    createVitals: vi.fn(),
    listVitals: vi.fn(async () => ({ rows: [], total: 0 })),
    timelineSources: vi.fn(async () => ({ vitals: [], documents: [] })),
    listDocuments: vi.fn(async () => []),
  },
}));

const { patientsService } = await import('./patients.service.ts');
const { patientDocumentsService } = await import('./patient-documents.service.ts');
const { patientsRepository: repo } = await import('./patients.repository.ts');
const { auditService } = await import('../../audit/index.ts');

const ctx = makeCtx(['patients.create', 'patients.read', 'patients.history.update']);

function profileRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    mrn: 'MRN-2026-000042',
    version: 4,
    firstName: 'Anita',
    lastName: 'Sharma',
    fullName: 'Anita Sharma',
    gender: 'FEMALE',
    dateOfBirth: new Date('1984-03-14T00:00:00Z'),
    dobIsEstimated: false,
    phone: '9876543210',
    alternatePhone: null,
    email: null,
    addressLine1: null,
    addressLine2: null,
    city: 'Pune',
    state: null,
    postalCode: null,
    idProofType: 'AADHAAR',
    idProofNumberEncrypted: 'v1.secret',
    idProofLast4: '0123',
    idProofHash: 'hash',
    emergencyContactName: null,
    emergencyContactRelation: null,
    emergencyContactPhone: null,
    bloodGroup: null,
    noKnownAllergies: false,
    allergies: [],
    historyItems: [],
    vitals: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: null,
    ...overrides,
  };
}

const registration = {
  firstName: 'Anita',
  middleName: null,
  lastName: 'Sharma',
  gender: 'FEMALE' as const,
  dateOfBirth: '1984-03-14',
  phone: '9876543210',
  alternatePhone: null,
  email: null,
  addressLine1: null,
  addressLine2: null,
  city: 'Pune',
  state: null,
  postalCode: null,
  idProof: { type: 'AADHAAR' as const, number: '2345 6789 0124' },
  emergencyContact: null,
  category: 'GENERAL' as const,
  categoryCardNumber: null,
  corporateName: null,
  abhaNumber: null,
  abhaAddress: null,
  insurerName: null,
  insurancePolicyNumber: null,
  insuranceValidUntil: null,
  confirmNotDuplicate: false,
};

beforeEach(() => {
  vi.mocked(repo.findProfile).mockResolvedValue(profileRow() as never);
  vi.mocked(repo.create).mockResolvedValue({ id: 'p1', fullName: 'Anita Sharma' } as never);
});

describe('patientsService.register', () => {
  it('stops on possible duplicates and says why', async () => {
    vi.mocked(repo.findPossibleDuplicates).mockResolvedValue([
      { id: 'p0', mrn: 'MRN-2025-000001', fullName: 'Anita Sharma', gender: 'FEMALE', dateOfBirth: new Date('1984-03-14'), dobIsEstimated: false, phone: '9000000000', city: null, createdAt: new Date(), idProofHash: null },
    ] as never);

    await expect(patientsService.register(ctx, registration)).rejects.toMatchObject({
      code: 'POSSIBLE_DUPLICATES',
      details: { candidates: [expect.objectContaining({ mrn: 'MRN-2025-000001', reasons: ['Same name and similar age'] })] },
    });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('registers after the duplicate warning is confirmed, without checking again', async () => {
    await patientsService.register(ctx, { ...registration, confirmNotDuplicate: true });
    expect(repo.findPossibleDuplicates).not.toHaveBeenCalled();
    expect(repo.create).toHaveBeenCalled();
  });

  it('takes the MRN in the same transaction and never stores the Aadhaar number', async () => {
    vi.mocked(repo.findPossibleDuplicates).mockResolvedValue([]);
    const patient = await patientsService.register(ctx, registration);

    const data = vi.mocked(repo.create).mock.calls[0]![0];
    expect(data.mrn).toBe('MRN-2026-000042');
    expect(data.fullName).toBe('Anita Sharma');
    expect(data.idProofLast4).toBe('0124');
    expect(data.idProofNumberEncrypted).toBeNull();
    expect(patient.idProof).toEqual({ type: 'AADHAAR', last4: '0123' });
    expect(JSON.stringify(patient)).not.toContain('v1.secret');
  });

  it('estimates the date of birth from an age', async () => {
    vi.mocked(repo.findPossibleDuplicates).mockResolvedValue([]);
    const { dateOfBirth: _, ...withoutDob } = registration;
    await patientsService.register(ctx, { ...withoutDob, ageYears: 40 });

    const data = vi.mocked(repo.create).mock.calls[0]![0];
    expect(data.dobIsEstimated).toBe(true);
    expect((data.dateOfBirth as Date).getUTCFullYear()).toBe(new Date().getUTCFullYear() - 40);
  });
});

describe('patientsService.registerEmergency', () => {
  it('registers an unknown patient with a placeholder name, no phone and an estimated birth date', async () => {
    vi.mocked(repo.create).mockImplementationOnce(async (data) => ({ id: 'p9', version: 1, ...data }) as never);
    const tx = { __tx: true } as never;
    const res = await patientsService.registerEmergency(
      ctx,
      { firstName: null, lastName: null, gender: 'UNKNOWN', ageYears: 40, phone: null, placeholderName: 'Unknown ER-000001' },
      tx,
    );
    const data = vi.mocked(repo.create).mock.calls.at(-1)![0];
    expect(data).toMatchObject({ firstName: 'Unknown ER-000001', fullName: 'Unknown ER-000001', gender: 'UNKNOWN', phone: '', dobIsEstimated: true });
    expect(vi.mocked(repo.create).mock.calls.at(-1)![1]).toBe(tx);
    expect(res).toMatchObject({ id: 'p9', mrn: 'MRN-2026-000042' });
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'patient', patientId: 'p9' }), tx);
  });
});

describe('patientsService.getProfile', () => {
  it('audits every view of the record', async () => {
    await patientsService.getProfile(ctx, 'p1');
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ action: 'read', patientId: 'p1' }));
  });

  it('audits reading the vitals, the timeline and the document list', async () => {
    vi.mocked(repo.findPatient).mockResolvedValue(profileRow() as never);
    await patientsService.listVitals(ctx, 'p1', { page: 1, pageSize: 20 });
    await patientsService.timeline(ctx, 'p1');
    await patientDocumentsService.list(ctx, 'p1');
    const reads = vi.mocked(auditService.record).mock.calls.map(([, entry]) => [entry.action, entry.entity, entry.patientId]);
    expect(reads).toEqual([['read', 'vitals', 'p1'], ['read', 'patient', 'p1'], ['read', 'patient_document', 'p1']]);
  });
});

describe('patientsService.updateMedicalHistory', () => {
  const existing = profileRow({
    allergies: [
      { id: 'a1', allergen: 'Penicillin', reaction: null, severity: 'SEVERE' },
      { id: 'a2', allergen: 'Peanuts', reaction: null, severity: 'MILD' },
    ],
  });

  it('soft-deletes removed items, updates changed ones and adds new ones', async () => {
    vi.mocked(repo.findProfile).mockResolvedValue(existing as never);

    await patientsService.updateMedicalHistory(ctx, 'p1', {
      bloodGroup: 'O_POS',
      noKnownAllergies: false,
      allergies: [
        { id: 'a1', kind: 'DRUG', allergen: 'Penicillin', reaction: 'Rash', severity: 'SEVERE' },
        { kind: 'OTHER', allergen: 'Latex', reaction: null, severity: 'MODERATE' },
      ],
      conditions: [],
      surgeries: [],
      version: 4,
    });

    expect(repo.updateAllergy).toHaveBeenCalledWith('a1', expect.objectContaining({ reaction: 'Rash' }), expect.anything());
    expect(repo.updateAllergy).toHaveBeenCalledWith('a2', expect.objectContaining({ deletedAt: expect.any(Date) }), expect.anything());
    expect(repo.createAllergies).toHaveBeenCalledWith([expect.objectContaining({ allergen: 'Latex', patientId: 'p1' })], expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ entity: 'patient_history', changes: expect.objectContaining({ bloodGroup: { from: null, to: 'O_POS' } }) }),
      expect.anything(),
    );
  });

  it('refuses an item id that is not on this patient', async () => {
    vi.mocked(repo.findProfile).mockResolvedValue(existing as never);
    await expect(
      patientsService.updateMedicalHistory(ctx, 'p1', {
        bloodGroup: null,
        noKnownAllergies: false,
        allergies: [{ id: '00000000-0000-7000-8000-000000000099', kind: 'FOOD', allergen: 'X', reaction: null, severity: 'MILD' }],
        conditions: [],
        surgeries: [],
        version: 4,
      }),
    ).rejects.toMatchObject({ code: 'UNKNOWN_ITEM' });
  });
});

describe('patientsService.update', () => {
  it('refuses to overwrite a newer version of the record', async () => {
    vi.mocked(repo.findPatient).mockResolvedValue(profileRow({ version: 5 }) as never);
    await expect(patientsService.update(ctx, 'p1', { firstName: 'Anu', version: 4 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
    expect(repo.update).not.toHaveBeenCalled();
  });


  it('audits an ID proof change in masked form only', async () => {
    const before = profileRow({ idProofType: 'AADHAAR', idProofLast4: '0123', idProofHash: 'old' });
    vi.mocked(repo.findPatient).mockResolvedValue(before as never);
    vi.mocked(repo.update).mockImplementation(async (_id, data) => ({ ...before, ...data }) as never);

    await patientsService.update(ctx, 'p1', { idProof: { type: 'PAN', number: 'ABCDE1234F' }, version: 4 });

    const entry = vi.mocked(auditService.record).mock.calls.at(-1)![1];
    expect(entry.changes?.idProof).toEqual({ from: 'AADHAAR ending 0123', to: 'PAN ending 234F' });
    expect(JSON.stringify(entry)).not.toContain('ABCDE1234F');
  });
});
