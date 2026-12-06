import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    pricedServices: vi.fn(),
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async (_ctx: unknown, key: string) => (key === 'bill' ? 'BILL-26-27-00001' : 'RCPT-26-27-000001')),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-2026-000001', fullName: 'Asha Rao', phone: '9876543210', dateOfBirth: '1984-03-14', category: 'GENERAL', corporateName: null, insurerName: null })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-2026-000001', fullName: 'Asha Rao' }]])),
  },
}));
// Patients in these tests have no tariff: every bill uses the service master price.
vi.mock('./tariffs.service.ts', () => ({ resolveTariff: vi.fn(async () => null) }));
vi.mock('./billing.repository.ts', () => ({
  billingRepository: {
    findBill: vi.fn(),
    createBill: vi.fn(),
    updateBill: vi.fn(),
    replaceItems: vi.fn(),
    changePaid: vi.fn(async () => true),
    lockPatientAccount: vi.fn(),
    createPayment: vi.fn(async (data: Record<string, unknown>) => ({ id: 'payment-1', ...data, bill: null, receivedAt: new Date(), createdBy: 'user-1' })),
    paymentsForBill: vi.fn(async () => []),
    findPayment: vi.fn(),
    depositBalance: vi.fn(async () => 0),
    accountTotals: vi.fn(),
    collectionsByMode: vi.fn(),
  },
}));

const { billingService, priceLine, billTotals } = await import('./billing.service.ts');
const { billingRepository: repo } = await import('./billing.repository.ts');
const { settingsService } = await import('../settings/index.ts');
const { auditService } = await import('../../audit/index.ts');
const { publish } = await import('../../common/events.ts');

const cashier = makeCtx(['billing.read', 'billing.bills.create', 'billing.payments.record']);
const manager = makeCtx(['billing.read', 'billing.bills.create', 'billing.payments.record', 'billing.refunds.create', 'billing.discount.approve', 'billing.bills.cancel']);

const consult = { id: 'svc-consult', code: 'CONS', name: 'Consultation', category: 'CONSULTATION', isActive: true, priceMinor: 50000, tax: null as { name: string; rateBasisPoints: number } | null };
const dressing = { id: 'svc-dress', code: 'DRESS', name: 'Dressing', category: 'PROCEDURE', isActive: true, priceMinor: 20000, tax: { name: 'GST 18%', rateBasisPoints: 1800 } };

function bill(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bill-1',
    hospitalId: 'h',
    branchId: 'b',
    billNumber: null,
    patientId: 'patient-1',
    status: 'DRAFT',
    source: 'MANUAL',
    note: null,
    subtotalMinor: 50000,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: 50000,
    paidMinor: 0,
    creditedMinor: 0,
    tariffId: null,
    tariffName: null,
    tariffOverrideReason: null,
    payerKind: 'SELF',
    payerName: null,
    corporateId: null,
    payerShareMinor: 0,
    discountReason: null,
    discountApprovedBy: null,
    finalisedAt: null,
    finalisedBy: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 2,
    createdBy: null,
    updatedBy: null,
    items: [{ ...priceLine(consult, 1, 0), id: 'line-1' }],
    _count: { items: 1 },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(settingsService.pricedServices).mockResolvedValue(new Map([[consult.id, consult], [dressing.id, dressing]]) as never);
  vi.mocked(repo.createBill).mockImplementation(async (data) => bill({ ...data, items: [] }) as never);
  vi.mocked(repo.updateBill).mockImplementation(async (_id, data) => bill(data as Record<string, unknown>) as never);
});

describe('priceLine', () => {
  it('takes the discount off before tax and rounds tax to the paisa', () => {
    // 3 x ₹200 = ₹600, less ₹55.55 = ₹544.45, GST 18% = ₹98.001 -> ₹98.00
    expect(priceLine(dressing, 3, 5555)).toMatchObject({ unitPriceMinor: 20000, discountMinor: 5555, taxMinor: 9800, totalMinor: 54445 + 9800, taxName: 'GST 18%' });
  });

  it('has no tax for a service without one', () => {
    expect(priceLine(consult, 2, 0)).toMatchObject({ taxMinor: 0, taxRateBasisPoints: 0, totalMinor: 100000 });
  });

  it('refuses a discount larger than the line', () => {
    expect(() => priceLine(consult, 1, 50001)).toThrow(expect.objectContaining({ code: 'DISCOUNT_TOO_LARGE' }));
  });

  it('copies the HSN/SAC code from the service onto the line', () => {
    expect(priceLine({ ...dressing, hsnSac: '999312' }, 1, 0).hsnSac).toBe('999312');
    expect(priceLine(consult, 1, 0).hsnSac).toBeNull();
  });

  it('adds lines up into the bill totals', () => {
    const lines = [priceLine(consult, 1, 0), priceLine(dressing, 2, 1000)];
    expect(billTotals(lines)).toEqual({ subtotalMinor: 90000, discountMinor: 1000, taxMinor: 7020, totalMinor: 96020 });
  });
});

describe('bills', () => {
  it('starts a draft with prices copied from the service master, and audits it for the patient', async () => {
    await billingService.createBill(cashier, { patientId: 'patient-1', note: null, discountReason: null, tariffId: null, tariffOverrideReason: null, items: [{ serviceId: consult.id, quantity: 1, discountMinor: 0 }, { serviceId: dressing.id, quantity: 1, discountMinor: 0 }] });
    const data = vi.mocked(repo.createBill).mock.calls[0]![0] as { totalMinor: number; items: { create: { unitPriceMinor: number; taxRateBasisPoints: number }[] } };
    expect(data.totalMinor).toBe(50000 + 20000 + 3600);
    expect(data.items.create.map((l) => [l.unitPriceMinor, l.taxRateBasisPoints])).toEqual([[50000, 0], [20000, 1800]]);
    expect(auditService.record).toHaveBeenCalledWith(cashier, expect.objectContaining({ action: 'create', entity: 'bill', patientId: 'patient-1' }), expect.anything());
  });

  it('will not bill a service that is no longer in use', async () => {
    vi.mocked(settingsService.pricedServices).mockResolvedValue(new Map([[consult.id, { ...consult, isActive: false }]]) as never);
    await expect(billingService.createBill(cashier, { patientId: 'patient-1', note: null, discountReason: null, tariffId: null, tariffOverrideReason: null, items: [{ serviceId: consult.id, quantity: 1, discountMinor: 0 }] })).rejects.toMatchObject({ code: 'INVALID_SERVICE' });
  });

  it('needs a reason for any discount', async () => {
    await expect(billingService.createBill(cashier, { patientId: 'patient-1', note: null, discountReason: null, tariffId: null, tariffOverrideReason: null, items: [{ serviceId: consult.id, quantity: 1, discountMinor: 5000 }] })).rejects.toMatchObject({ code: 'DISCOUNT_REASON_REQUIRED' });
  });

  it('changes only drafts', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill({ status: 'FINAL', billNumber: 'BILL-26-27-00001' }) as never);
    await expect(billingService.updateBill(cashier, 'bill-1', { version: 2, note: 'x' })).rejects.toMatchObject({ code: 'BILL_NOT_DRAFT' });
  });

  it('refuses a stale edit', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill() as never);
    await expect(billingService.updateBill(cashier, 'bill-1', { version: 1, note: 'x' })).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('finalising numbers the bill from the bill sequence', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill() as never);
    const result = await billingService.finaliseBill(cashier, 'bill-1', { version: 2 });
    expect(settingsService.nextId).toHaveBeenCalledWith(cashier, 'bill', expect.anything());
    expect(repo.updateBill).toHaveBeenCalledWith('bill-1', expect.objectContaining({ status: 'FINAL', billNumber: 'BILL-26-27-00001', discountApprovedBy: null }), expect.anything(), 2);
    expect(result.status).toBe('FINAL');
  });

  it('a discounted bill can only be finalised by someone who approves discounts, who is recorded', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill({ discountMinor: 5000, totalMinor: 45000, discountReason: 'Staff family' }) as never);
    await expect(billingService.finaliseBill(cashier, 'bill-1', { version: 2 })).rejects.toMatchObject({ status: 403, code: 'DISCOUNT_APPROVAL_REQUIRED' });
    expect(settingsService.nextId).not.toHaveBeenCalled();

    await billingService.finaliseBill(manager, 'bill-1', { version: 2 });
    expect(repo.updateBill).toHaveBeenCalledWith('bill-1', expect.objectContaining({ discountApprovedBy: manager.user.id }), expect.anything(), 2);
  });

  it('cancels a draft, but a final bill only with permission and once refunded', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill() as never);
    await billingService.cancelBill(cashier, 'bill-1', { version: 2, reason: 'Wrong patient' });
    expect(repo.updateBill).toHaveBeenCalledWith('bill-1', expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Wrong patient' }), expect.anything(), 2);

    vi.mocked(repo.findBill).mockResolvedValue(bill({ status: 'FINAL', billNumber: 'BILL-26-27-00001', paidMinor: 10000 }) as never);
    await expect(billingService.cancelBill(cashier, 'bill-1', { version: 2, reason: 'x' })).rejects.toMatchObject({ status: 403 });
    await expect(billingService.cancelBill(manager, 'bill-1', { version: 2, reason: 'x' })).rejects.toMatchObject({ code: 'BILL_HAS_PAYMENTS' });
  });

  it('marks each bill with where it was made', async () => {
    const tx = { __tx: true } as never;
    await billingService.createVisitBill(cashier, { patientId: 'patient-1', note: 'OPD visit OPD-1', fee: null, serviceIds: [consult.id] }, tx);
    await billingService.createRunningBill(cashier, { patientId: 'patient-1', note: 'Inpatient stay IPD-1' }, tx);
    await billingService.createSaleBill(cashier, { patientId: 'patient-1', note: 'Pharmacy sale PH-1', items: [] }, tx);
    await billingService.createBill(cashier, { patientId: 'patient-1', items: [{ serviceId: consult.id, quantity: 1, discountMinor: 0 }] } as never);
    expect(vi.mocked(repo.createBill).mock.calls.map(([data]) => data.source)).toEqual(['OPD', 'IPD', 'PHARMACY', undefined]);
  });

  it('leaves an inpatient running bill to IPD discharge: no finalising or cancelling here', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill({ source: 'IPD' }) as never);
    await expect(billingService.finaliseBill(manager, 'bill-1', { version: 2 })).rejects.toMatchObject({ code: 'IPD_BILL' });
    await expect(billingService.cancelBill(manager, 'bill-1', { version: 2, reason: 'x' })).rejects.toMatchObject({ code: 'IPD_BILL' });
    expect(repo.updateBill).not.toHaveBeenCalled();
  });

  it('tells OPD when a visit bill is cancelled, so the visit can be billed again', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill({ source: 'OPD' }) as never);
    await billingService.cancelBill(cashier, 'bill-1', { version: 2, reason: 'Wrong fee' });
    expect(publish).toHaveBeenCalledWith(cashier, expect.objectContaining({ name: 'BillingBillCancelled', billId: 'bill-1', source: 'OPD' }), expect.anything());
  });
});

describe('payments', () => {
  const finalBill = () => bill({ status: 'FINAL', billNumber: 'BILL-26-27-00001' });
  const pay = (overrides: Record<string, unknown> = {}) => ({ patientId: 'patient-1', billId: 'bill-1', kind: 'PAYMENT', mode: 'CASH', amountMinor: 20000, reference: null, note: null, ...overrides }) as never;

  it('takes a payment on a final bill and gives it a receipt number', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(finalBill() as never);
    const receipt = await billingService.recordPayment(cashier, pay());
    expect(repo.lockPatientAccount).toHaveBeenCalledWith('patient-1', expect.anything());
    expect(repo.changePaid).toHaveBeenCalledWith('bill-1', 20000, expect.anything());
    expect(receipt.receiptNumber).toBe('RCPT-26-27-000001');
    expect(auditService.record).toHaveBeenCalledWith(cashier, expect.objectContaining({ entity: 'payment', patientId: 'patient-1' }), expect.anything());
  });

  it('will not take payment on a draft', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill() as never);
    await expect(billingService.recordPayment(cashier, pay())).rejects.toMatchObject({ code: 'BILL_NOT_FINAL' });
  });

  it('will not take more than the balance due', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(finalBill() as never);
    vi.mocked(repo.changePaid).mockResolvedValueOnce(false);
    await expect(billingService.recordPayment(cashier, pay({ amountMinor: 60000 }))).rejects.toMatchObject({ code: 'AMOUNT_OVER_BALANCE' });
    expect(repo.createPayment).not.toHaveBeenCalled();
  });

  it('pays from the deposit only when the deposit holds enough', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(finalBill() as never);
    vi.mocked(repo.depositBalance).mockResolvedValue(10000);
    await expect(billingService.recordPayment(cashier, pay({ mode: 'ADVANCE', amountMinor: 20000 }))).rejects.toMatchObject({ code: 'NOT_ENOUGH_DEPOSIT' });
    await billingService.recordPayment(cashier, pay({ mode: 'ADVANCE', amountMinor: 10000 }));
    expect(repo.createPayment).toHaveBeenCalledWith(expect.objectContaining({ mode: 'ADVANCE', amountMinor: 10000 }), expect.anything());
  });

  it('takes a deposit without a bill, never in ADVANCE mode', async () => {
    await billingService.recordPayment(cashier, pay({ kind: 'DEPOSIT', billId: null }));
    expect(repo.changePaid).not.toHaveBeenCalled();
    await expect(billingService.recordPayment(cashier, pay({ kind: 'DEPOSIT', billId: 'bill-1' }))).rejects.toMatchObject({ code: 'INVALID_PAYMENT' });
    await expect(billingService.recordPayment(cashier, pay({ kind: 'DEPOSIT', billId: null, mode: 'ADVANCE' }))).rejects.toMatchObject({ code: 'INVALID_PAYMENT' });
  });

  it('refunds need their own permission, and take back what was paid on the bill', async () => {
    vi.mocked(repo.findBill).mockResolvedValue(finalBill() as never);
    await expect(billingService.recordPayment(cashier, pay({ kind: 'REFUND' }))).rejects.toMatchObject({ status: 403 });
    await billingService.recordPayment(manager, pay({ kind: 'REFUND', amountMinor: 5000 }));
    expect(repo.changePaid).toHaveBeenCalledWith('bill-1', -5000, expect.anything());
  });

  it('refunds from the deposit up to its balance', async () => {
    vi.mocked(repo.depositBalance).mockResolvedValue(3000);
    await expect(billingService.recordPayment(manager, pay({ kind: 'REFUND', billId: null, amountMinor: 5000 }))).rejects.toMatchObject({ code: 'NOT_ENOUGH_DEPOSIT' });
  });

  it("will not use one patient's bill for another", async () => {
    vi.mocked(repo.findBill).mockResolvedValue(bill({ status: 'FINAL', billNumber: 'B', patientId: 'patient-2' }) as never);
    await expect(billingService.recordPayment(cashier, pay())).rejects.toMatchObject({ code: 'INVALID_PAYMENT' });
  });
});

describe('patient account and collections', () => {
  it('shows what is due and the deposit, and audits the read', async () => {
    vi.mocked(repo.accountTotals).mockResolvedValue({ billedMinor: 100000, paidMinor: 60000, draftBills: 1, unpaidBills: 1, lastPaymentAt: null });
    vi.mocked(repo.depositBalance).mockResolvedValue(5000);
    expect(await billingService.patientAccount(cashier, 'patient-1')).toMatchObject({ dueMinor: 40000, depositBalanceMinor: 5000 });
    expect(auditService.record).toHaveBeenCalledWith(cashier, expect.objectContaining({ action: 'read', patientId: 'patient-1' }));
  });

  it('totals the day by mode, leaving deposit transfers out of the money', async () => {
    vi.mocked(repo.collectionsByMode).mockResolvedValue([
      { mode: 'CASH', received: 150000n, refunded: 20000n, count: 4n },
      { mode: 'UPI', received: 50000n, refunded: null, count: 1n },
      { mode: 'ADVANCE', received: 30000n, refunded: null, count: 1n },
    ]);
    const day = await billingService.collections(cashier, '2026-10-30');
    expect(day).toMatchObject({ receivedMinor: 200000, refundedMinor: 20000, netMinor: 180000 });
    expect(day.byMode.map((m) => m.mode)).toEqual(['ADVANCE', 'CASH', 'UPI']);
    const range = vi.mocked(repo.collectionsByMode).mock.calls[0]![1];
    expect(range.start.toISOString()).toBe('2026-10-29T18:30:00.000Z');
  });
});

describe('getPayment', () => {
  it('returns one receipt and audits it as a read of the patient record', async () => {
    vi.mocked(repo.findPayment).mockResolvedValueOnce({
      id: 'payment-9', receiptNumber: 'RCPT-0009', patientId: 'patient-1', billId: 'bill-1', kind: 'PAYMENT', mode: 'UPI', amountMinor: 25000,
      reference: null, note: null, receivedAt: new Date(), createdBy: 'user-1', bill: { id: 'bill-1', billNumber: 'BILL-26-27-00001' },
    } as never);
    const receipt = await billingService.getPayment(cashier, 'payment-9');
    expect(receipt).toMatchObject({ receiptNumber: 'RCPT-0009', amountMinor: 25000, patient: { mrn: 'MRN-2026-000001' }, bill: { billNumber: 'BILL-26-27-00001' } });
    expect(auditService.record).toHaveBeenCalledWith(cashier, expect.objectContaining({ action: 'read', entity: 'payment', patientId: 'patient-1' }));
  });

  it('is a 404 for a receipt of another branch', async () => {
    vi.mocked(repo.findPayment).mockResolvedValueOnce(null);
    await expect(billingService.getPayment(cashier, 'nope')).rejects.toMatchObject({ status: 404 });
  });
});

describe('the inpatient running bill (for IPD)', () => {
  const tx = { __tx: true } as never;

  it('takes an advance deposit inside the caller transaction', async () => {
    const res = await billingService.takeDeposit(cashier, { patientId: 'patient-1', amountMinor: 200000, mode: 'CASH', note: 'Advance' }, tx);
    expect(res.receiptNumber).toBe('RCPT-26-27-000001');
    expect(repo.lockPatientAccount).toHaveBeenCalledWith('patient-1', tx);
    expect(repo.createPayment).toHaveBeenCalledWith(expect.objectContaining({ kind: 'DEPOSIT', mode: 'CASH', billId: null, amountMinor: 200000 }), tx);
    expect(auditService.record).toHaveBeenCalledWith(cashier, expect.objectContaining({ patientId: 'patient-1' }), tx);
  });

  it('finalises keeping other lines, replacing room lines, with a bill number', async () => {
    const room = { ...priceLine({ id: null, code: 'ROOM-GENERAL', name: 'old', category: 'ROOM', priceMinor: 1, tax: null }, 1, 0), id: 'line-room' };
    vi.mocked(repo.findBill)
      .mockResolvedValueOnce(bill({ items: [{ ...priceLine(consult, 1, 0), id: 'line-1' }, room] }) as never)
      .mockResolvedValueOnce(bill({ status: 'FINAL', billNumber: 'BILL-26-27-00001', totalMinor: 450000 }) as never);
    vi.mocked(repo.updateBill).mockResolvedValueOnce(bill({ status: 'FINAL', totalMinor: 450000 }) as never);

    const res = await billingService.finaliseRunningBill(cashier, 'bill-1', [{ code: 'ROOM-GENERAL', name: 'Room', quantity: 4, unitPriceMinor: 100000, tax: null }], tx);

    const lines = vi.mocked(repo.replaceItems).mock.calls[0]![1];
    expect(lines.map((l) => [l.code, l.totalMinor])).toEqual([['CONS', 50000], ['ROOM-GENERAL', 400000]]);
    expect(lines[0]).toHaveProperty('hsnSac');
    expect(repo.updateBill).toHaveBeenCalledWith('bill-1', expect.objectContaining({ status: 'FINAL', billNumber: 'BILL-26-27-00001', totalMinor: 450000 }), tx, 2);
    expect(res.billNumber).toBe('BILL-26-27-00001');
  });

  it('refuses to finalise a bill that is not a draft', async () => {
    vi.mocked(repo.findBill).mockResolvedValueOnce(bill({ status: 'FINAL' }) as never);
    await expect(billingService.finaliseRunningBill(cashier, 'bill-1', [], tx)).rejects.toMatchObject({ code: 'BILL_NOT_DRAFT' });
  });

  it('applies as much of the deposit as is due, with its own receipt', async () => {
    vi.mocked(repo.findBill).mockResolvedValueOnce(bill({ status: 'FINAL', billNumber: 'BILL-1', totalMinor: 450000, paidMinor: 0 }) as never);
    vi.mocked(repo.depositBalance).mockResolvedValueOnce(300000);

    const applied = await billingService.applyDeposit(cashier, 'bill-1', tx);

    expect(applied).toBe(300000);
    expect(repo.changePaid).toHaveBeenCalledWith('bill-1', 300000, tx);
    expect(repo.createPayment).toHaveBeenCalledWith(expect.objectContaining({ kind: 'PAYMENT', mode: 'ADVANCE', billId: 'bill-1', amountMinor: 300000 }), tx);
  });

  it('uses no more of the deposit than the bill owes, and nothing when the deposit is empty', async () => {
    vi.mocked(repo.findBill).mockResolvedValueOnce(bill({ status: 'FINAL', billNumber: 'BILL-1', totalMinor: 100000, paidMinor: 40000 }) as never);
    vi.mocked(repo.depositBalance).mockResolvedValueOnce(300000);
    expect(await billingService.applyDeposit(cashier, 'bill-1', tx)).toBe(60000);

    vi.mocked(repo.findBill).mockResolvedValueOnce(bill({ status: 'FINAL', billNumber: 'BILL-1', totalMinor: 100000, paidMinor: 0 }) as never);
    vi.mocked(repo.depositBalance).mockResolvedValueOnce(0);
    vi.mocked(repo.createPayment).mockClear();
    expect(await billingService.applyDeposit(cashier, 'bill-1', tx)).toBe(0);
    expect(repo.createPayment).not.toHaveBeenCalled();
  });

  it('reports how much of the bill the deposit paid', async () => {
    vi.mocked(repo.findBill).mockResolvedValueOnce(bill({ status: 'FINAL', billNumber: 'BILL-1', totalMinor: 100000, paidMinor: 100000 }) as never);
    vi.mocked(repo.paymentsForBill).mockResolvedValueOnce([
      { kind: 'PAYMENT', mode: 'ADVANCE', amountMinor: 70000 },
      { kind: 'PAYMENT', mode: 'CASH', amountMinor: 30000 },
    ] as never);
    const res = await billingService.runningBill(cashier, 'bill-1');
    expect(res).toMatchObject({ depositAppliedMinor: 70000, dueMinor: 0, status: 'FINAL' });
  });
});
