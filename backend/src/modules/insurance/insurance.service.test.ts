import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../../common/field-encryption.ts', () => ({ encryptField: vi.fn((v: string) => `enc(${v})`), blindIndex: vi.fn((v: string) => `hash(${v})`) }));
vi.mock('../../common/file-storage.ts', () => ({ fileStorage: { put: vi.fn(), read: vi.fn() }, detectFileType: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })), nextId: vi.fn(async (_ctx: unknown, key: string) => `${key}-1`) },
}));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Asha Rao', category: 'GENERAL', insurerName: null, corporateName: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Asha Rao' }]])),
    search: vi.fn(async () => ({ data: [] })),
  },
}));
vi.mock('../billing/index.ts', () => ({ billingService: { getBill: vi.fn() } }));
vi.mock('../ipd/index.ts', () => ({ ipdService: { admissionBrief: vi.fn(async () => ({ id: 'adm-1', admissionNumber: 'IP-1', patientId: 'patient-1' })) } }));

const NOW = new Date('2026-12-06T06:00:00Z');

const payer = (o: Record<string, unknown> = {}) => ({ id: 'ins-1', kind: 'INSURER', name: 'Star Health', code: 'STAR', contactName: null, phone: null, email: null, isActive: true, version: 1, ...o });
const policy = (o: Record<string, unknown> = {}) => ({
  id: 'pol-1',
  hospitalId: 'h',
  branchId: 'b',
  patientId: 'patient-1',
  insurerId: 'ins-1',
  tpaId: null,
  policyNumberEncrypted: 'enc',
  policyNumberLast4: '4321',
  policyNumberHash: 'hash',
  memberId: null,
  sumInsuredMinor: 500_000_00,
  validFrom: new Date('2026-01-01T00:00:00Z'),
  validTo: new Date('2027-12-31T00:00:00Z'),
  relationship: 'SELF',
  primaryHolderName: null,
  isActive: true,
  version: 1,
  ...o,
});
const preauth = (o: Record<string, unknown> = {}) => ({
  id: 'pa-1',
  preauthNumber: 'PA-1',
  patientId: 'patient-1',
  policyId: 'pol-1',
  policy: policy(),
  admissionId: null,
  admissionNumber: null,
  diagnosis: 'Appendicitis',
  plannedProcedure: null,
  requestedMinor: 100_000_00,
  approvedMinor: null,
  status: 'SUBMITTED',
  payerReference: null,
  queryNote: null,
  decisionNote: null,
  submittedAt: NOW,
  decidedAt: null,
  createdAt: NOW,
  enhancements: [],
  documents: [],
  version: 2,
  ...o,
});
const claim = (o: Record<string, unknown> = {}) => ({
  id: 'clm-1',
  claimNumber: 'CLM-1',
  patientId: 'patient-1',
  policyId: 'pol-1',
  policy: policy(),
  preauth: null,
  preauthId: null,
  billId: 'bill-1',
  billNumber: 'B-1',
  billTotalMinor: 120_000_00,
  claimedMinor: 100_000_00,
  status: 'SUBMITTED',
  submittedAt: new Date(NOW.getTime() - 10 * 86_400_000),
  queryNote: null,
  settledMinor: null,
  tdsMinor: null,
  disallowedMinor: null,
  disallowanceReason: null,
  settledOn: null,
  settlementReference: null,
  rejectionReason: null,
  closedAt: null,
  documents: [],
  version: 1,
  ...o,
});

vi.mock('./insurance.repository.ts', () => ({
  insuranceRepository: {
    findPayer: vi.fn(async () => payer()),
    findPayerByCode: vi.fn(async () => null),
    createPayer: vi.fn(async (d: Record<string, unknown>) => payer(d)),
    payersByIds: vi.fn(async () => [payer()]),
    findPolicy: vi.fn(async () => policy()),
    findActivePolicyByHash: vi.fn(async () => null),
    createPolicy: vi.fn(async (d: Record<string, unknown>) => policy(d)),
    findPreauth: vi.fn(async () => preauth()),
    createPreauth: vi.fn(async (d: Record<string, unknown>) => preauth({ ...d, status: 'DRAFT' })),
    updatePreauth: vi.fn(async (_id: string, d: Record<string, unknown>) => preauth(d)),
    createEnhancement: vi.fn(),
    updateEnhancement: vi.fn(),
    findClaim: vi.fn(async () => claim()),
    findLiveClaimForBill: vi.fn(async () => null),
    createClaim: vi.fn(async (d: Record<string, unknown>) => claim(d)),
    updateClaim: vi.fn(async (_id: string, d: Record<string, unknown>) => claim(d)),
    repointPatient: vi.fn(),
  },
}));

const { insuranceService, settlementStatus, claimAgeDays } = await import('./insurance.service.ts');
const { insuranceRepository: repo } = await import('./insurance.repository.ts');
const { billingService } = await import('../billing/index.ts');
const { publish } = await import('../../common/events.ts');

const ctx = makeCtx(['insurance.manage']);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

describe('policies', () => {
  it('stores the policy number encrypted with a blind index and returns only the last 4', async () => {
    const result = await insuranceService.createPolicy(ctx, {
      patientId: 'patient-1',
      insurerId: 'ins-1',
      tpaId: null,
      policyNumber: 'SH12344321',
      memberId: null,
      sumInsuredMinor: 500_000_00,
      validFrom: '2026-01-01',
      validTo: '2027-01-01',
      relationship: 'SELF',
      primaryHolderName: null,
    });
    const data = vi.mocked(repo.createPolicy).mock.calls[0]![0];
    expect(data.policyNumberEncrypted).toBe('enc(SH12344321)');
    expect(data.policyNumberHash).toBe('hash(ins-1:SH12344321)');
    expect(result.policyNumberLast4).toBe('4321');
    expect(JSON.stringify(result)).not.toContain('SH12344321');
  });

  it('refuses a TPA as the insurer', async () => {
    vi.mocked(repo.findPayer).mockResolvedValueOnce(payer({ kind: 'TPA' }) as never);
    await expect(
      insuranceService.createPolicy(ctx, { patientId: 'patient-1', insurerId: 'ins-1', tpaId: null, policyNumber: 'X1234', memberId: null, sumInsuredMinor: 1, validFrom: '2026-01-01', validTo: '2027-01-01', relationship: 'SELF', primaryHolderName: null }),
    ).rejects.toMatchObject({ code: 'INVALID_INSURER' });
  });
});

describe('pre-authorisation', () => {
  it('refuses an amount above the sum insured', async () => {
    await expect(insuranceService.createPreauth(ctx, { policyId: 'pol-1', admissionId: null, diagnosis: 'X', plannedProcedure: null, requestedMinor: 600_000_00 })).rejects.toMatchObject({ code: 'ABOVE_SUM_INSURED' });
  });

  it('takes a number from PA and links the admission', async () => {
    const result = await insuranceService.createPreauth(ctx, { policyId: 'pol-1', admissionId: 'adm-1', diagnosis: 'Appendicitis', plannedProcedure: null, requestedMinor: 100_000_00 });
    expect(result.preauthNumber).toBe('insurance_preauth-1');
    expect(result.admissionNumber).toBe('IP-1');
  });

  it('refuses a move the workflow does not allow', async () => {
    vi.mocked(repo.findPreauth).mockResolvedValueOnce(preauth({ status: 'DRAFT' }) as never);
    await expect(insuranceService.transitionPreauth(ctx, 'pa-1', { version: 2, status: 'APPROVED', approvedMinor: null, payerReference: null, note: null })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('needs a partial amount below the amount asked for', async () => {
    await expect(insuranceService.transitionPreauth(ctx, 'pa-1', { version: 2, status: 'PARTIALLY_APPROVED', approvedMinor: 100_000_00, payerReference: null, note: null })).rejects.toMatchObject({ code: 'NOT_PARTIAL' });
    await insuranceService.transitionPreauth(ctx, 'pa-1', { version: 2, status: 'PARTIALLY_APPROVED', approvedMinor: 80_000_00, payerReference: null, note: null });
    expect(vi.mocked(repo.updatePreauth).mock.calls[0]![1]).toMatchObject({ status: 'PARTIALLY_APPROVED', approvedMinor: 80_000_00 });
  });

  it('adds an approved enhancement to the approved amount', async () => {
    vi.mocked(repo.findPreauth).mockResolvedValueOnce(
      preauth({ status: 'APPROVED', approvedMinor: 100_000_00, enhancements: [{ id: 'e-1', requestedMinor: 20_000_00, status: 'PENDING' }] }) as never,
    );
    await insuranceService.decideEnhancement(ctx, 'pa-1', 'e-1', { approved: true, approvedMinor: 15_000_00, note: null });
    expect(vi.mocked(repo.updatePreauth).mock.calls[0]![1]).toMatchObject({ approvedMinor: 115_000_00 });
  });
});

describe('claims', () => {
  it('claims only a final bill of the same patient', async () => {
    vi.mocked(billingService.getBill).mockResolvedValueOnce({ id: 'bill-1', status: 'DRAFT', billNumber: null, totalMinor: 1000, patient: { id: 'patient-1' } } as never);
    await expect(insuranceService.createClaim(ctx, { billId: 'bill-1', policyId: 'pol-1', preauthId: null, claimedMinor: 500 })).rejects.toMatchObject({ code: 'BILL_NOT_FINAL' });
    vi.mocked(billingService.getBill).mockResolvedValueOnce({ id: 'bill-1', status: 'FINAL', billNumber: 'B-1', totalMinor: 1000, patient: { id: 'other' } } as never);
    await expect(insuranceService.createClaim(ctx, { billId: 'bill-1', policyId: 'pol-1', preauthId: null, claimedMinor: 500 })).rejects.toMatchObject({ code: 'WRONG_PATIENT' });
  });

  it('refuses a second claim on the same bill', async () => {
    vi.mocked(billingService.getBill).mockResolvedValueOnce({ id: 'bill-1', status: 'FINAL', billNumber: 'B-1', totalMinor: 1000, patient: { id: 'patient-1' } } as never);
    vi.mocked(repo.findLiveClaimForBill).mockResolvedValueOnce(claim() as never);
    await expect(insuranceService.createClaim(ctx, { billId: 'bill-1', policyId: 'pol-1', preauthId: null, claimedMinor: 500 })).rejects.toMatchObject({ code: 'BILL_ALREADY_CLAIMED' });
  });

  it('settles with TDS and a disallowance, and publishes InsuranceClaimSettled', async () => {
    const result = await insuranceService.settleClaim(ctx, 'clm-1', {
      version: 1,
      settledMinor: 85_000_00,
      tdsMinor: 5_000_00,
      disallowedMinor: 10_000_00,
      disallowanceReason: 'Non-medical items',
      settledOn: '2026-12-05',
      settlementReference: 'UTR123',
    });
    expect(result.status).toBe('PARTIALLY_SETTLED');
    expect(publish).toHaveBeenCalledWith(ctx, expect.objectContaining({ name: 'InsuranceClaimSettled', billId: 'bill-1', settledMinor: 85_000_00, tdsMinor: 5_000_00 }), expect.anything());
  });

  it('refuses to settle a closed claim', async () => {
    vi.mocked(repo.findClaim).mockResolvedValueOnce(claim({ status: 'REJECTED' }) as never);
    await expect(insuranceService.settleClaim(ctx, 'clm-1', { version: 1, settledMinor: 1, tdsMinor: 0, disallowedMinor: 0, disallowanceReason: null, settledOn: '2026-12-05', settlementReference: null })).rejects.toMatchObject({ code: 'CLAIM_CLOSED' });
  });

  it('works out the settlement status and ageing', () => {
    expect(settlementStatus(1000, { settledMinor: 900, tdsMinor: 100, disallowedMinor: 0 })).toBe('SETTLED');
    expect(settlementStatus(1000, { settledMinor: 800, tdsMinor: 100, disallowedMinor: 0 })).toBe('PARTIALLY_SETTLED');
    expect(() => settlementStatus(1000, { settledMinor: 1000, tdsMinor: 100, disallowedMinor: 0 })).toThrow();
    expect(claimAgeDays(new Date('2026-12-01T00:00:00Z'), null, NOW)).toBe(5);
  });
});
