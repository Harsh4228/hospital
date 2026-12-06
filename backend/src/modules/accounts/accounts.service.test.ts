import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn(() => null) }));
vi.mock('../settings/index.ts', () => ({
  settingsService: { getHospitalSummary: vi.fn(async () => ({ name: 'City & Care Hospital', timezone: 'Asia/Kolkata' })), nextId: vi.fn(async () => 'JV-2026-000001') },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../billing/index.ts', () => ({ billingService: { collections: vi.fn(), revenueLines: vi.fn() } }));
vi.mock('./accounts.repository.ts', () => ({
  accountsRepository: {
    lock: vi.fn(),
    countGroups: vi.fn(async () => 6),
    createGroup: vi.fn(),
    createLedger: vi.fn(),
    findGroup: vi.fn(),
    findGroupByCode: vi.fn(),
    findLedger: vi.fn(),
    findLedgerByCode: vi.fn(),
    ledgersByIds: vi.fn(),
    systemLedgers: vi.fn(),
    voucherNumbers: vi.fn(async () => []),
    createVoucher: vi.fn(),
    findVoucher: vi.fn(),
    markReversed: vi.fn(async () => true),
    findDayEnd: vi.fn(),
  },
}));

const { accountsRepository: repo } = await import('./accounts.repository.ts');
const { billingService } = await import('../billing/index.ts');
const { auditService } = await import('../../audit/index.ts');
const { accountsService, assertBalanced, dayEndEntries, tallyXml, SYSTEM_LEDGERS } = await import('./accounts.service.ts');

const ctx = makeCtx(['accounts.read', 'accounts.vouchers.manage', 'accounts.post']);
const NOW = new Date('2026-12-06T06:00:00Z');
const CASH = '00000000-0000-7000-8000-00000000c001';
const RENT = '00000000-0000-7000-8000-00000000c002';
const ledgerIds = Object.fromEntries(Object.keys(SYSTEM_LEDGERS).map((k) => [k, `ledger-${k}`])) as Record<keyof typeof SYSTEM_LEDGERS, string>;

function voucherRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v-1',
    voucherNumber: 'JV-2026-000001',
    type: 'JOURNAL',
    voucherDate: new Date('2026-12-05T00:00:00Z'),
    narration: 'Rent',
    totalMinor: 10000,
    status: 'POSTED',
    source: 'MANUAL',
    dayEndDate: null,
    reversalOfId: null,
    reversedById: null,
    reversedAt: null,
    reverseReason: null,
    version: 1,
    createdAt: NOW,
    createdBy: null,
    lines: [
      { id: 'l-1', ledgerId: RENT, debitMinor: 10000, creditMinor: 0, note: null, ledger: { code: 'RENT', name: 'Rent' } },
      { id: 'l-2', ledgerId: CASH, debitMinor: 0, creditMinor: 10000, note: null, ledger: { code: 'CASH', name: 'Cash' } },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(repo.createVoucher).mockImplementation(async (data, lines) => voucherRow({ ...data, lines: lines.map((l, i) => ({ id: `l-${i}`, ...l, ledger: { code: 'X', name: 'X' } })) }) as never);
  vi.mocked(repo.systemLedgers).mockResolvedValue(Object.entries(ledgerIds).map(([systemKey, id]) => ({ id, systemKey })) as never);
});

describe('assertBalanced', () => {
  it('returns the total when debits equal credits', () => {
    expect(assertBalanced([{ debitMinor: 500, creditMinor: 0 }, { debitMinor: 0, creditMinor: 500 }])).toBe(500);
  });

  it('refuses unequal debits and credits', () => {
    expect(() => assertBalanced([{ debitMinor: 500, creditMinor: 0 }, { debitMinor: 0, creditMinor: 400 }])).toThrow(expect.objectContaining({ code: 'UNBALANCED_VOUCHER' }));
  });

  it('refuses a line with both a debit and a credit', () => {
    expect(() => assertBalanced([{ debitMinor: 500, creditMinor: 500 }, { debitMinor: 0, creditMinor: 0 }])).toThrow(expect.objectContaining({ code: 'INVALID_LINE' }));
  });
});

describe('createVoucher', () => {
  const input = {
    type: 'PAYMENT' as const,
    voucherDate: '2026-12-05',
    narration: 'December rent',
    lines: [
      { ledgerId: RENT, debitMinor: 10000, creditMinor: 0, note: null },
      { ledgerId: CASH, debitMinor: 0, creditMinor: 10000, note: null },
    ],
  };

  it('posts a balanced payment with a JV number, audited', async () => {
    vi.mocked(repo.ledgersByIds).mockResolvedValue([
      { id: RENT, isActive: true, cashOrBank: false, name: 'Rent' },
      { id: CASH, isActive: true, cashOrBank: true, name: 'Cash' },
    ] as never);
    const v = await accountsService.createVoucher(ctx, input);
    expect(v.voucherNumber).toBe('JV-2026-000001');
    expect(vi.mocked(repo.createVoucher).mock.calls[0]![0]).toMatchObject({ totalMinor: 10000, type: 'PAYMENT', source: 'MANUAL' });
    expect(auditService.record).toHaveBeenCalledWith(ctx, expect.objectContaining({ entity: 'account_voucher', action: 'create' }), expect.anything());
  });

  it('refuses a payment that does not credit cash or bank', async () => {
    vi.mocked(repo.ledgersByIds).mockResolvedValue([
      { id: RENT, isActive: true, cashOrBank: false, name: 'Rent' },
      { id: CASH, isActive: true, cashOrBank: false, name: 'Suspense' },
    ] as never);
    await expect(accountsService.createVoucher(ctx, input)).rejects.toMatchObject({ code: 'VOUCHER_TYPE_RULE' });
    expect(repo.createVoucher).not.toHaveBeenCalled();
  });

  it('refuses a voucher dated after today', async () => {
    await expect(accountsService.createVoucher(ctx, { ...input, voucherDate: '2026-12-07' })).rejects.toMatchObject({ code: 'DATE_IN_FUTURE' });
  });
});

describe('reverseVoucher', () => {
  it('posts the lines swapped and marks the original reversed', async () => {
    vi.mocked(repo.findVoucher).mockResolvedValue(voucherRow() as never);
    await accountsService.reverseVoucher(ctx, 'v-1', { version: 1, reason: 'Wrong ledger' });
    const lines = vi.mocked(repo.createVoucher).mock.calls[0]![1];
    expect(lines.map((l) => [l.ledgerId, l.debitMinor, l.creditMinor])).toEqual([
      [RENT, 0, 10000],
      [CASH, 10000, 0],
    ]);
    expect(vi.mocked(repo.createVoucher).mock.calls[0]![0]).toMatchObject({ source: 'REVERSAL', reversalOfId: 'v-1', voucherDate: new Date('2026-12-06T00:00:00Z') });
    expect(repo.markReversed).toHaveBeenCalledWith('v-1', 1, expect.objectContaining({ reverseReason: 'Wrong ledger' }), expect.anything());
  });

  it('refuses to reverse twice', async () => {
    vi.mocked(repo.findVoucher).mockResolvedValue(voucherRow({ status: 'REVERSED' }) as never);
    await expect(accountsService.reverseVoucher(ctx, 'v-1', { version: 1, reason: 'Again' })).rejects.toMatchObject({ code: 'VOUCHER_REVERSED' });
  });
});

describe('day-end posting', () => {
  it('builds a balanced journal: bills to receivables, income and GST; money to cash and bank', () => {
    const lines = dayEndEntries(ledgerIds, {
      revenue: [
        { category: 'CONSULTATION', totalMinor: 50000 },
        { category: 'PHARMACY', totalMinor: 11800, taxMinor: 1800 },
      ],
      byMode: [
        { mode: 'CASH', netMinor: 40000 },
        { mode: 'UPI', netMinor: 10000 },
        { mode: 'ADVANCE', netMinor: 5000 },
      ],
    });
    const by = Object.fromEntries(lines.map((l) => [l.ledgerId, l.debitMinor - l.creditMinor]));
    expect(by).toEqual({
      [ledgerIds.PATIENT_RECEIVABLES]: 11800,
      [ledgerIds.OPD_INCOME]: -50000,
      [ledgerIds.PHARMACY_INCOME]: -10000,
      [ledgerIds.GST_OUTPUT]: -1800,
      [ledgerIds.CASH]: 40000,
      [ledgerIds.BANK]: 10000,
    });
    expect(assertBalanced(lines)).toBe(61800);
  });

  it('posts the day once', async () => {
    vi.mocked(billingService.collections).mockResolvedValue({ date: '2026-12-05', byMode: [{ mode: 'CASH', receivedMinor: 50000, refundedMinor: 0, netMinor: 50000, count: 1 }], receivedMinor: 50000, refundedMinor: 0, netMinor: 50000 });
    vi.mocked(billingService.revenueLines).mockResolvedValue([{ billId: 'b', serviceId: null, code: 'C', name: 'C', category: 'CONSULTATION', quantity: 1, totalMinor: 50000 }]);
    vi.mocked(repo.findDayEnd).mockResolvedValue(null);
    await accountsService.postDayEnd(ctx, '2026-12-05');
    expect(vi.mocked(repo.createVoucher).mock.calls[0]![0]).toMatchObject({ source: 'DAY_END', type: 'JOURNAL', totalMinor: 50000, dayEndDate: new Date('2026-12-05T00:00:00Z') });
    expect(repo.lock).toHaveBeenCalledWith(expect.stringContaining('day-end'), expect.anything());

    vi.mocked(repo.findDayEnd).mockResolvedValue(voucherRow({ source: 'DAY_END' }) as never);
    await expect(accountsService.postDayEnd(ctx, '2026-12-05')).rejects.toMatchObject({ code: 'DAY_END_POSTED' });
  });

  it('refuses today, which is not over', async () => {
    await expect(accountsService.postDayEnd(ctx, '2026-12-06')).rejects.toMatchObject({ code: 'DAY_NOT_OVER' });
  });
});

describe('tallyXml', () => {
  it('writes vouchers with Tally signs and escaped text', () => {
    const out = tallyXml([voucherRow({ narration: 'Rent <Dec> & co' }) as never], 'City & Care');
    expect(out).toContain('<SVCURRENTCOMPANY>City &amp; Care</SVCURRENTCOMPANY>');
    expect(out).toContain('<DATE>20261205</DATE>');
    expect(out).toContain('<NARRATION>Rent &lt;Dec&gt; &amp; co</NARRATION>');
    expect(out).toContain('<AMOUNT>-100.00</AMOUNT>');
    expect(out).toContain('<AMOUNT>100.00</AMOUNT>');
  });
});
