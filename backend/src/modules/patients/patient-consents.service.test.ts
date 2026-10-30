import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../../common/file-storage.ts', async () => {
  const actual = await vi.importActual<typeof import('../../common/file-storage.ts')>('../../common/file-storage.ts');
  return { detectFileType: actual.detectFileType, fileStorage: { put: vi.fn(), read: vi.fn() } };
});
vi.mock('./patients.repository.ts', () => ({
  patientsRepository: {
    findPatient: vi.fn(async () => ({ id: 'patient-1', mrn: 'MRN-2026-000001', fullName: 'Asha Rao' })),
    listConsents: vi.fn(async () => []),
    findConsent: vi.fn(),
    findDocument: vi.fn(),
    createConsent: vi.fn(async (data: Record<string, unknown>) => consent(data)),
    updateConsent: vi.fn(async (_id: string, data: Record<string, unknown>) => consent({ ...data })),
    documentTitles: vi.fn(async () => new Map([['doc-1', 'Consent for appendectomy']])),
  },
}));

const { patientConsentsService, signatureBytes } = await import('./patient-consents.service.ts');
const { patientsRepository: repo } = await import('./patients.repository.ts');
const { fileStorage } = await import('../../common/file-storage.ts');
const { auditService } = await import('../../audit/index.ts');

const nurse = makeCtx(['patients.read', 'patients.consents.record']);
// A real (1 x 1) PNG, padded past the minimum size.
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]).toString('base64');

function consent(overrides: Record<string, unknown> = {}) {
  return {
    id: 'consent-1',
    hospitalId: 'h',
    branchId: 'b',
    patientId: 'patient-1',
    type: 'PROCEDURE',
    details: 'Appendectomy',
    givenBy: 'PATIENT',
    signerName: 'Asha Rao',
    signerRelation: null,
    witnessName: 'Nurse Joy',
    language: 'Hindi',
    signatureKey: 'patients/patient-1/consents/x.png',
    documentId: null,
    status: 'GIVEN',
    givenAt: new Date(),
    withdrawnAt: null,
    withdrawnBy: null,
    withdrawnReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 1,
    createdBy: null,
    updatedBy: null,
    ...overrides,
  };
}

const input = (overrides: Record<string, unknown> = {}) =>
  ({ type: 'PROCEDURE', details: 'Appendectomy', givenBy: 'PATIENT', signerName: 'Asha Rao', signerRelation: null, witnessName: 'Nurse Joy', language: 'Hindi', signaturePng: PNG, documentId: null, ...overrides }) as never;

beforeEach(() => vi.clearAllMocks());

describe('signatureBytes', () => {
  it('accepts a PNG and refuses anything else or an empty one', () => {
    expect(signatureBytes(PNG).subarray(0, 4).toString('hex')).toBe('89504e47');
    expect(() => signatureBytes(Buffer.from('%PDF-1.7 '.repeat(20)).toString('base64'))).toThrow(expect.objectContaining({ code: 'INVALID_SIGNATURE' }));
    expect(() => signatureBytes(Buffer.from('89504e470d0a1a0a', 'hex').toString('base64'))).toThrow(expect.objectContaining({ code: 'INVALID_SIGNATURE' }));
  });
});

describe('recording a consent', () => {
  it('stores the signature as a file and the consent with its key, audited for the patient', async () => {
    const result = await patientConsentsService.record(nurse, 'patient-1', input());
    expect(fileStorage.put).toHaveBeenCalledWith(expect.stringMatching(/^patients\/patient-1\/consents\/.+\.png$/), expect.any(Buffer), 'image/png');
    expect(repo.createConsent).toHaveBeenCalledWith(expect.objectContaining({ type: 'PROCEDURE', signatureKey: expect.stringContaining('consents/') }), expect.anything());
    expect(result).toMatchObject({ hasSignature: true, status: 'GIVEN' });
    expect(result).not.toHaveProperty('signatureKey');
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'create', patientId: 'patient-1' }), expect.anything());
  });

  it('needs a signature or a scanned form', async () => {
    await expect(patientConsentsService.record(nurse, 'patient-1', input({ signaturePng: null }))).rejects.toMatchObject({ code: 'SIGNATURE_OR_FORM_REQUIRED' });
  });

  it("takes a scanned form only if it is one of this patient's consent forms", async () => {
    vi.mocked(repo.findDocument).mockResolvedValueOnce({ id: 'doc-1', kind: 'SCAN' } as never);
    await expect(patientConsentsService.record(nurse, 'patient-1', input({ signaturePng: null, documentId: 'doc-1' }))).rejects.toMatchObject({ code: 'INVALID_DOCUMENT' });

    vi.mocked(repo.findDocument).mockResolvedValueOnce({ id: 'doc-1', kind: 'CONSENT_FORM' } as never);
    vi.mocked(repo.createConsent).mockResolvedValueOnce(consent({ signatureKey: null, documentId: 'doc-1' }) as never);
    const result = await patientConsentsService.record(nurse, 'patient-1', input({ signaturePng: null, documentId: 'doc-1' }));
    expect(fileStorage.put).not.toHaveBeenCalled();
    expect(result).toMatchObject({ hasSignature: false, document: { id: 'doc-1', title: 'Consent for appendectomy' } });
  });

  it('keeps the relation only for a guardian', async () => {
    await patientConsentsService.record(nurse, 'patient-1', input({ signerRelation: 'Brother' }));
    expect(repo.createConsent).toHaveBeenCalledWith(expect.objectContaining({ signerRelation: null }), expect.anything());
  });
});

describe('withdrawing a consent', () => {
  it('keeps the consent, marked withdrawn with the reason', async () => {
    vi.mocked(repo.findConsent).mockResolvedValueOnce(consent() as never);
    await patientConsentsService.withdraw(nurse, 'patient-1', 'consent-1', { reason: 'Patient changed their mind', version: 1 });
    expect(repo.updateConsent).toHaveBeenCalledWith('consent-1', expect.objectContaining({ status: 'WITHDRAWN', withdrawnReason: 'Patient changed their mind', withdrawnBy: nurse.user.id }), expect.anything(), 1);
  });

  it('refuses twice, and a stale version', async () => {
    vi.mocked(repo.findConsent).mockResolvedValueOnce(consent({ status: 'WITHDRAWN' }) as never);
    await expect(patientConsentsService.withdraw(nurse, 'patient-1', 'consent-1', { reason: 'x', version: 1 })).rejects.toMatchObject({ code: 'CONSENT_WITHDRAWN' });
    vi.mocked(repo.findConsent).mockResolvedValueOnce(consent({ version: 4 }) as never);
    await expect(patientConsentsService.withdraw(nurse, 'patient-1', 'consent-1', { reason: 'x', version: 1 })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });
});

describe('reading consents', () => {
  it('audits the list and opening a signature', async () => {
    await patientConsentsService.list(nurse, 'patient-1');
    expect(auditService.record).toHaveBeenCalledWith(nurse, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
    vi.mocked(repo.findConsent).mockResolvedValueOnce(consent() as never);
    vi.mocked(fileStorage.read).mockResolvedValueOnce({ pipe: vi.fn() } as never);
    await patientConsentsService.openSignature(nurse, 'patient-1', 'consent-1');
    expect(auditService.record).toHaveBeenLastCalledWith(nurse, expect.objectContaining({ action: 'read', entityId: 'consent-1' }));
  });

  it('has no signature to open for a paper-only consent', async () => {
    vi.mocked(repo.findConsent).mockResolvedValueOnce(consent({ signatureKey: null, documentId: 'doc-1' }) as never);
    await expect(patientConsentsService.openSignature(nurse, 'patient-1', 'consent-1')).rejects.toMatchObject({ status: 404 });
  });
});
