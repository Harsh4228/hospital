import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../settings/index.ts', () => ({ settingsService: { nextId: vi.fn(async () => 'CN/26-27/00001') } }));
vi.mock('../patients/index.ts', () => ({ patientsService: { brief: vi.fn() } }));
vi.mock('./billing.repository.ts', () => ({ billingRepository: { findBill: vi.fn() } }));

function tariff(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cghs',
    code: 'CGHS',
    name: 'CGHS 2026',
    payerKind: 'SCHEME',
    categories: ['CGHS'],
    corporateId: null,
    payerShareBasisPoints: 10_000,
    isActive: true,
    note: null,
    version: 1,
    ...overrides,
  };
}

vi.mock('./tariffs.repository.ts', () => ({
  tariffsRepository: {
    findTariff: vi.fn(async () => tariff()),
    tariffForCategory: vi.fn(async () => null),
    findCorporateByName: vi.fn(async () => null),
    findCorporate: vi.fn(async () => null),
    rates: vi.fn(async () => [{ serviceId: 'svc-1', priceMinor: 30_000 }]),
    addCredit: vi.fn(async () => true),
    createCreditNote: vi.fn(async (data: Record<string, unknown>) => ({ id: 'cn-1', issuedAt: new Date(), ...data })),
  },
}));

const { resolveTariff, tariffsService } = await import('./tariffs.service.ts');
const { tariffsRepository: repo } = await import('./tariffs.repository.ts');
const { billingRepository } = await import('./billing.repository.ts');

const ctx = makeCtx(['billing.bills.create', 'billing.credit_notes.create']);
const general = { category: 'GENERAL', corporateName: null, insurerName: null };
const cghs = { category: 'CGHS', corporateName: null, insurerName: null };

beforeEach(() => vi.clearAllMocks());

describe('resolveTariff', () => {
  it('uses master prices when the category has no tariff and none is chosen', async () => {
    expect(await resolveTariff(ctx, general, null, null, tx as never)).toBeNull();
  });

  it('uses the category tariff with its rates', async () => {
    vi.mocked(repo.tariffForCategory).mockResolvedValueOnce(tariff() as never);
    const t = await resolveTariff(ctx, cghs, null, null, tx as never);
    expect(t).toMatchObject({ id: 'cghs', payerKind: 'SCHEME', payerName: 'CGHS 2026', overridden: false });
    expect(t!.rates.get('svc-1')).toBe(30_000);
  });

  it('needs a reason to bill on a tariff other than the category one', async () => {
    await expect(resolveTariff(ctx, general, 'cghs', null, tx as never)).rejects.toMatchObject({ code: 'TARIFF_REASON_REQUIRED' });
    const t = await resolveTariff(ctx, general, 'cghs', 'Card shown after registration', tx as never);
    expect(t?.overridden).toBe(true);
  });

  it('refuses a tariff that is switched off, unless a draft already uses it', async () => {
    vi.mocked(repo.findTariff).mockResolvedValueOnce(tariff({ isActive: false }) as never);
    await expect(resolveTariff(ctx, general, 'cghs', 'reason', tx as never)).rejects.toMatchObject({ code: 'INVALID_TARIFF' });
    vi.mocked(repo.findTariff).mockResolvedValueOnce(tariff({ isActive: false }) as never);
    expect(await resolveTariff(ctx, null, 'cghs', null, tx as never, { keep: true })).toMatchObject({ id: 'cghs' });
  });

  it('names the company for a corporate tariff', async () => {
    vi.mocked(repo.findCorporateByName).mockResolvedValueOnce({ id: 'corp-1', name: 'Tata Steel' } as never);
    vi.mocked(repo.tariffForCategory).mockResolvedValueOnce(tariff({ id: 'corp', payerKind: 'CORPORATE', corporateId: 'corp-1', payerShareBasisPoints: 8_000 }) as never);
    vi.mocked(repo.findCorporate).mockResolvedValueOnce({ id: 'corp-1', name: 'Tata Steel' } as never);
    const t = await resolveTariff(ctx, { category: 'CORPORATE', corporateName: 'tata steel', insurerName: null }, null, null, tx as never);
    expect(repo.tariffForCategory).toHaveBeenCalledWith(expect.any(String), 'CORPORATE', 'corp-1', expect.anything());
    expect(t).toMatchObject({ payerName: 'Tata Steel', payerShareBasisPoints: 8_000 });
  });
});

describe('credit notes', () => {
  const finalBill = { id: 'bill-1', billNumber: 'INV/26-27/00012', patientId: 'patient-1', status: 'FINAL', totalMinor: 100_000, payerShareMinor: 0, creditedMinor: 0, paidMinor: 40_000, version: 3 };

  it('issues a numbered credit note on a final bill', async () => {
    vi.mocked(billingRepository.findBill).mockResolvedValueOnce(finalBill as never);
    const note = await tariffsService.issueCreditNote(ctx, 'bill-1', { amountMinor: 10_000, reason: 'X-ray not done', version: 3 });
    expect(repo.addCredit).toHaveBeenCalledWith('bill-1', 10_000, expect.anything());
    expect(note).toMatchObject({ creditNoteNumber: 'CN/26-27/00001', amountMinor: 10_000 });
  });

  it('refuses a draft, and more than the patient still owes', async () => {
    vi.mocked(billingRepository.findBill).mockResolvedValueOnce({ ...finalBill, status: 'DRAFT' } as never);
    await expect(tariffsService.issueCreditNote(ctx, 'bill-1', { amountMinor: 10_000, reason: 'X-ray not done', version: 3 })).rejects.toMatchObject({ code: 'BILL_NOT_FINAL' });
    vi.mocked(billingRepository.findBill).mockResolvedValueOnce(finalBill as never);
    vi.mocked(repo.addCredit).mockResolvedValueOnce(false);
    await expect(tariffsService.issueCreditNote(ctx, 'bill-1', { amountMinor: 70_000, reason: 'Wrong bill', version: 3 })).rejects.toMatchObject({
      code: 'CREDIT_OVER_DUE',
      message: expect.stringContaining('600.00'),
    });
  });
});
