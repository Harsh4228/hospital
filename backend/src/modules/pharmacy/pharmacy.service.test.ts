import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['user-1', 'A User']])) } }));
// A visit's doctorId is a staff id (as OPD stores it), so doctor names come from staff.
vi.mock('../staff/index.ts', () => ({ staffService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Doctor']])) } }));
vi.mock('../patients/index.ts', () => ({
  patientsService: {
    brief: vi.fn(async (_ctx: unknown, id: string) => ({ id, mrn: 'MRN-1', fullName: 'Patient Name' })),
    briefs: vi.fn(async () => new Map([['patient-1', { id: 'patient-1', mrn: 'MRN-1', fullName: 'Patient Name' }]])),
    allergies: vi.fn(async () => []),
  },
}));
vi.mock('../inventory/index.ts', () => ({
  inventoryService: {
    findSupplier: vi.fn(async (_hId: string, id: string) => (id === 'supp-1' ? { id: 'supp-1', name: 'Med Corp', isActive: true } : null)),
  },
}));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    nextId: vi.fn(async (_ctx: unknown, seq: string) => `${seq.toUpperCase()}-0001`),
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
  },
}));
vi.mock('../billing/index.ts', () => ({
  billingService: {
    createSaleBill: vi.fn(async () => 'bill-1'),
    billNumber: vi.fn(async () => 'BILL-0001'),
    changeRunningBill: vi.fn(async () => true),
  },
}));
vi.mock('../ipd/index.ts', () => ({
  ipdService: {
    admissionBrief: vi.fn(async () => ({ id: 'adm-1', admissionNumber: 'IPD-1', patientId: 'patient-1', billId: 'run-bill-1', status: 'ADMITTED', wardName: 'Ward A', bedCode: 'A-01' })),
  },
}));
vi.mock('../opd/index.ts', () => ({
  opdService: {
    findCompletedVisit: vi.fn(),
    listCompletedPrescriptions: vi.fn(),
  },
}));

vi.mock('./pharmacy.repository.ts', () => ({
  pharmacyRepository: {
    listMedicines: vi.fn(),
    findMedicineById: vi.fn(),
    findMedicineByCode: vi.fn(),
    findMedicineByCodeOrName: vi.fn(async () => null),
    findMedicinesByIds: vi.fn(),
    createMedicine: vi.fn(),
    updateMedicine: vi.fn(),
    listBatches: vi.fn(),
    findBatchById: vi.fn(),
    createBatch: vi.fn(),
    changeStock: vi.fn(async () => 0),
    returnLinesOfSale: vi.fn(async () => []),
    lockSale: vi.fn(async () => true),
    findAvailableBatchesForMedicine: vi.fn(async () => []),
    listIndents: vi.fn(),
    findIndentById: vi.fn(),
    findIndentBySaleId: vi.fn(async () => null),
    createIndent: vi.fn(),
    claimIndent: vi.fn(async () => true),
    setIndentLineDispensed: vi.fn(),
    listPurchases: vi.fn(),
    findPurchaseById: vi.fn(),
    createPurchase: vi.fn(),
    createAdjustment: vi.fn(),
    findCompletedSalesForPrescriptions: vi.fn(async () => []),
    listSales: vi.fn(),
    findSaleById: vi.fn(),
    createSale: vi.fn(),
    createReturn: vi.fn(),
    createMovement: vi.fn(),
    batchBalance: vi.fn(async () => 0),
    createRegisterEntry: vi.fn(),
    overviewStats: vi.fn(),
  },
}));

const { pharmacyService, allocateFirstExpiry, allergyMatches, returnedPerLine } = await import('./pharmacy.service.ts');
const { pharmacyRepository: repo } = await import('./pharmacy.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { billingService } = await import('../billing/index.ts');
const { opdService } = await import('../opd/index.ts');

const pharmacist = makeCtx(['pharmacy.read', 'pharmacy.medicines.manage', 'pharmacy.purchases.create', 'pharmacy.stock.adjust', 'pharmacy.dispense', 'pharmacy.returns.create']);

describe('allocateFirstExpiry', () => {
  it('allocates from batches in expiry order', () => {
    const batches = [
      { id: 'b1', quantity: 5 },
      { id: 'b2', quantity: 10 },
    ];
    const takes = allocateFirstExpiry(batches, 8);
    expect(takes).toEqual([
      { batchId: 'b1', quantity: 5 },
      { batchId: 'b2', quantity: 3 },
    ]);
  });

  it('returns null if total batch stock cannot cover requested quantity', () => {
    const batches = [{ id: 'b1', quantity: 4 }];
    const takes = allocateFirstExpiry(batches, 5);
    expect(takes).toBeNull();
  });
});

describe('pharmacyService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('listPrescriptions', () => {
    it("names the visit's doctor from staff records", async () => {
      vi.mocked(opdService.listCompletedPrescriptions).mockResolvedValue({
        rows: [{ id: 'visit-1', visitNumber: 'OPD-1', patientId: 'patient-1', doctorId: 'doc-1', completedAt: new Date('2026-11-22T10:00:00Z'), medicines: [{}] }],
        total: 1,
      } as never);
      const page = await pharmacyService.listPrescriptions(pharmacist, { page: 1, pageSize: 25 });
      expect(page.data[0]).toMatchObject({ doctorId: 'doc-1', doctorName: 'Dr Doctor', status: 'PENDING' });
    });

    it('finds a prescribed medicine by its name from the medicine list, not only by code', async () => {
      vi.mocked(opdService.findCompletedVisit).mockResolvedValue({
        id: 'visit-1', visitNumber: 'OPD-1', patientId: 'patient-1', doctorId: 'doc-1', completedAt: new Date('2026-11-22T10:00:00Z'),
        medicines: [{ id: 'line-1', medicineId: null, medicine: 'paracetamol 500 mg', dose: '1 tab', frequency: '1-1-1', duration: '3 days', instructions: null }],
      } as never);
      vi.mocked(repo.findMedicineByCodeOrName).mockResolvedValue({ id: 'med-1' } as never);
      vi.mocked(repo.findMedicineById).mockResolvedValue({ id: 'med-1', name: 'Paracetamol 500 mg', code: 'PCM500', batches: [] } as never);
      const rx = await pharmacyService.getPrescription(pharmacist, 'visit-1');
      expect(repo.findMedicineByCodeOrName).toHaveBeenCalledWith(pharmacist.user.branchId, 'paracetamol 500 mg');
      expect(rx.items[0]).toMatchObject({ medicine: 'paracetamol 500 mg', medicineId: 'med-1' });
    });
  });

  describe('createMedicine', () => {
    it('creates a new medicine and records audit', async () => {
      vi.mocked(repo.findMedicineByCode).mockResolvedValue(null);
      vi.mocked(repo.createMedicine).mockResolvedValue({
        id: 'med-1',
        hospitalId: pharmacist.user.hospitalId,
        branchId: pharmacist.user.branchId,
        code: 'PARACET500',
        name: 'Paracetamol 500mg',
        genericName: 'Paracetamol',
        category: 'Analgesics',
        form: 'Tablet',
        strength: '500 mg',
        unit: 'strip',
        priceMinor: 2000,
        taxPercent: 5,
        reorderLevel: 50,
        schedule: null,
        quantityOnHand: 0,
        isActive: true,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        createdBy: pharmacist.user.id,
        updatedBy: pharmacist.user.id,
      });

      const result = await pharmacyService.createMedicine(pharmacist, {
        code: 'PARACET500',
        name: 'Paracetamol 500mg',
        genericName: 'Paracetamol',
        category: 'Analgesics',
        form: 'Tablet',
        strength: '500 mg',
        unit: 'strip',
        priceMinor: 2000,
        taxPercent: 5,
        reorderLevel: 50,
        schedule: null,
      });

      expect(result.id).toBe('med-1');
      expect(result.code).toBe('PARACET500');
      expect(auditService.record).toHaveBeenCalled();
    });

    it('refuses duplicate medicine code in the branch', async () => {
      vi.mocked(repo.findMedicineByCode).mockResolvedValue({ id: 'med-existing' } as never);

      await expect(
        pharmacyService.createMedicine(pharmacist, {
          code: 'PARACET500',
          name: 'Paracetamol 500mg',
          genericName: null,
          category: null,
          form: 'Tablet',
          strength: null,
          unit: 'strip',
          priceMinor: 2000,
          taxPercent: 5,
          reorderLevel: 50,
          schedule: null,
        }),
      ).rejects.toThrow(/already exists/);
    });
  });

  describe('createPurchase', () => {
    it('refuses an invalid supplier', async () => {
      await expect(
        pharmacyService.createPurchase(pharmacist, {
          supplierId: 'supp-invalid',
          supplierInvoiceNumber: null,
          invoiceDate: null,
          note: null,
          lines: [{ medicineId: 'med-1', batchNumber: 'B1', expiryDate: '2027-12-31', quantity: 10, unitCostMinor: 1000, mrpMinor: 1500 }],
        }),
      ).rejects.toThrow(/Choose an active supplier/);
    });

    it('reads the new purchase back inside its own transaction, before it is committed', async () => {
      const line = { medicineId: 'med-1', batchNumber: 'B1', expiryDate: new Date('2027-12-31'), quantity: 10, unitCostMinor: 1000, mrpMinor: 1500, lineTotalMinor: 10000 };
      vi.mocked(repo.findMedicinesByIds).mockResolvedValue([{ id: 'med-1' }] as never);
      vi.mocked(repo.createPurchase).mockResolvedValue({ id: 'pur-1', lines: [line] } as never);
      vi.mocked(repo.createBatch).mockResolvedValue({ id: 'batch-1' } as never);
      vi.mocked(repo.findPurchaseById).mockImplementation(async (_b, _id, db) =>
        ((db as unknown) === tx ? { id: 'pur-1', purchaseNumber: 'P-1', supplierId: 'supp-1', receivedAt: new Date(), invoiceDate: null, lines: [{ ...line, id: 'l1', medicine: { name: 'Paracetamol' } }] } : null) as never,
      );
      const purchase = await pharmacyService.createPurchase(pharmacist, {
        supplierId: 'supp-1',
        supplierInvoiceNumber: null,
        invoiceDate: null,
        note: null,
        lines: [{ medicineId: 'med-1', batchNumber: 'B1', expiryDate: '2027-12-31', quantity: 10, unitCostMinor: 1000, mrpMinor: 1500 }],
      });
      expect(purchase).toMatchObject({ id: 'pur-1', supplierName: 'Med Corp', lineCount: 1 });
    });
  });

  describe('dispense and sales', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
    const medicine = { id: 'med-1', code: 'MED-1', name: 'Amoxicillin 500', genericName: 'Amoxicillin', isActive: true, priceMinor: 2000, taxPercent: 5, quantityOnHand: 50, reorderLevel: 10 };
    const batch = { id: 'batch-1', medicineId: 'med-1', batchNumber: 'B-1', expiryDate: inDays(100), quantity: 20 };
    const visit = { id: 'visit-1', patientId: 'patient-1', visitNumber: 'OPD-1', status: 'COMPLETED', medicines: [{ id: 'rx-1', medicineId: 'med-1', medicine: 'Amoxicillin 500' }] };
    const dispenseBody = (items: object[], extra: object = {}) => ({ visitId: 'visit-1', patientId: 'patient-1', note: null, allergyOverrideReason: null, items, ...extra }) as never;
    const line = { prescriptionItemId: 'rx-1', substitutionReason: null, medicineId: 'med-1', batchId: 'batch-1', quantity: 5 };

    beforeEach(async () => {
      const { patientsService } = await import('../patients/index.ts');
      const { opdService } = await import('../opd/index.ts');
      vi.mocked(patientsService.allergies).mockResolvedValue([]);
      vi.mocked(opdService.findCompletedVisit).mockResolvedValue(visit as never);
      vi.mocked(repo.findMedicineById).mockResolvedValue(medicine as never);
      vi.mocked(repo.findBatchById).mockResolvedValue(batch as never);
      vi.mocked(repo.changeStock).mockResolvedValue(45);
      vi.mocked(repo.createSale).mockResolvedValue({ id: 'sale-1', saleNumber: 'PHARMACY_SALE-0001' } as never);
      vi.mocked(repo.findSaleById).mockResolvedValue({ id: 'sale-1', saleNumber: 'PHARMACY_SALE-0001', patientId: 'patient-1', createdAt: new Date(), lines: [] } as never);
    });

    it('refuses an expired batch', async () => {
      vi.mocked(repo.findBatchById).mockResolvedValue({ ...batch, batchNumber: 'B-OLD', expiryDate: inDays(-10) } as never);
      await expect(pharmacyService.dispense(pharmacist, dispenseBody([line]))).rejects.toMatchObject({ code: 'EXPIRED_BATCH' });
      expect(repo.changeStock).not.toHaveBeenCalled();
    });

    it('refuses when the conditional stock update finds too little (another counter took it)', async () => {
      vi.mocked(repo.changeStock).mockResolvedValue(null);
      await expect(pharmacyService.dispense(pharmacist, dispenseBody([line]))).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
      expect(billingService.createSaleBill).not.toHaveBeenCalled();
    });

    it('prices from the medicine master, takes stock by a conditional update and bills the sale', async () => {
      await pharmacyService.dispense(pharmacist, dispenseBody([{ ...line, unitPriceMinor: 1, taxPercent: 0 }]));
      expect(repo.changeStock).toHaveBeenCalledWith('med-1', 'batch-1', -5, expect.anything());
      const [, lines] = vi.mocked(repo.createSale).mock.calls[0]!;
      // 5 x ₹20 = ₹100, 5% tax = ₹5: the price sent by the browser is ignored.
      expect(lines[0]).toMatchObject({ unitPriceMinor: 2000, taxPercent: 5, taxMinor: 500, totalMinor: 10500, prescriptionItemId: 'rx-1' });
      expect(vi.mocked(repo.createSale).mock.calls[0]![0]).toMatchObject({ subtotalMinor: 10000, taxMinor: 500, totalMinor: 10500 });
      expect(billingService.createSaleBill).toHaveBeenCalled();
      expect(repo.createMovement).toHaveBeenCalledWith(expect.objectContaining({ type: 'DISPENSE', quantity: -5, balanceAfter: 45, referenceId: vi.mocked(repo.createSale).mock.calls[0]![0].id }), expect.anything());
    });

    it('can dispense part of a prescription', async () => {
      await pharmacyService.dispense(pharmacist, dispenseBody([{ ...line, quantity: 2 }]));
      expect(repo.changeStock).toHaveBeenCalledWith('med-1', 'batch-1', -2, expect.anything());
    });

    it('needs a reason to give a different medicine than prescribed, and records it', async () => {
      const other = { ...line, medicineId: 'med-2', batchId: 'batch-2' };
      await expect(pharmacyService.dispense(pharmacist, dispenseBody([other]))).rejects.toMatchObject({ code: 'SUBSTITUTION_REASON_REQUIRED' });
      vi.mocked(repo.findMedicineById).mockResolvedValue({ ...medicine, id: 'med-2', name: 'Azithromycin', genericName: null } as never);
      vi.mocked(repo.findBatchById).mockResolvedValue({ ...batch, id: 'batch-2', medicineId: 'med-2' } as never);
      await pharmacyService.dispense(pharmacist, dispenseBody([{ ...other, substitutionReason: 'Out of stock, doctor agreed' }]));
      expect(vi.mocked(repo.createSale).mock.calls[0]![1][0]).toMatchObject({ substitutionReason: 'Out of stock, doctor agreed' });
    });

    it('stops at a recorded drug allergy until a reason is given, then audits the override', async () => {
      const { patientsService } = await import('../patients/index.ts');
      vi.mocked(patientsService.allergies).mockResolvedValue(['amoxicillin']);
      await expect(pharmacyService.dispense(pharmacist, dispenseBody([line]))).rejects.toMatchObject({
        code: 'ALLERGY_WARNING',
        details: { allergyWarnings: [{ medicineId: 'med-1', allergens: ['amoxicillin'] }] },
      });
      expect(repo.changeStock).not.toHaveBeenCalled();

      await pharmacyService.dispense(pharmacist, dispenseBody([line], { allergyOverrideReason: 'Doctor confirmed: rash was not an allergy' }));
      expect(vi.mocked(auditService.record).mock.calls.at(-1)![1].summary).toMatch(/despite recorded allergy \(amoxicillin\): Doctor confirmed/);
    });

    it('checks allergies on a counter sale to a registered patient', async () => {
      const { patientsService } = await import('../patients/index.ts');
      vi.mocked(patientsService.allergies).mockResolvedValue(['Amoxicillin']);
      await expect(
        pharmacyService.createSale(pharmacist, { patientId: 'patient-1', note: null, allergyOverrideReason: null, prescriberName: null, prescriberRegistrationNumber: null, items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }] }),
      ).rejects.toMatchObject({ code: 'ALLERGY_WARNING' });
    });

    it('sells to a walk-in customer without a bill', async () => {
      await pharmacyService.createSale(pharmacist, { patientId: null, note: null, allergyOverrideReason: null, prescriberName: null, prescriberRegistrationNumber: null, items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }] });
      expect(billingService.createSaleBill).not.toHaveBeenCalled();
      expect(vi.mocked(repo.createSale).mock.calls[0]![0]).toMatchObject({ billId: null, totalMinor: 2100 });
    });
  });

  describe('allergyMatches', () => {
    it('matches an allergen in the name or generic name, ignoring case', () => {
      expect(allergyMatches(['Penicillin', 'sulfa', ' '], { name: 'Penicillin V 250', genericName: null })).toEqual(['Penicillin']);
      expect(allergyMatches(['amoxicillin'], { name: 'Mox 500', genericName: 'Amoxicillin' })).toEqual(['amoxicillin']);
      expect(allergyMatches(['aspirin'], { name: 'Paracetamol', genericName: 'Paracetamol' })).toEqual([]);
    });
  });

  describe('getSale', () => {
    it('shows how much of each line was already returned', async () => {
      const batch = { batchNumber: 'B-1', expiryDate: new Date('2027-01-31') };
      const saleLine = (id: string, quantity: number) => ({ id, medicineId: 'med-1', batchId: 'batch-1', quantity, unitPriceMinor: 2000, taxPercent: 5, taxMinor: 100, totalMinor: 2100, substitutionReason: null, medicine: { name: 'Paracetamol' }, batch });
      vi.mocked(repo.findSaleById).mockResolvedValue({ id: 'sale-1', saleNumber: 'PHS-1', patientId: null, billId: null, createdAt: new Date(), lines: [saleLine('l1', 2), saleLine('l2', 3)] } as never);
      vi.mocked(repo.returnLinesOfSale).mockResolvedValue([{ saleLineId: null, medicineId: 'med-1', batchId: 'batch-1', quantity: 3 }]);
      const sale = await pharmacyService.getSale(pharmacist, 'sale-1');
      expect(sale.lines.map((l) => l.returnedQuantity)).toEqual([2, 1]);
    });
  });

  describe('createReturn', () => {
    const sale = {
      id: 'sale-1',
      saleNumber: 'PHS-0001',
      patientId: 'patient-1',
      lines: [{ id: 'line-1', medicineId: 'med-1', batchId: 'batch-1', quantity: 4, unitPriceMinor: 2000, totalMinor: 8400, medicine: { name: 'Paracetamol', code: 'PCM' }, batch: { batchNumber: 'B-1', expiryDate: new Date(Date.now() + 86_400_000 * 90) } }],
    };
    const body = (quantity: number, saleLineId: string | null = null) => ({ saleId: 'sale-1', reason: 'Course changed', items: [{ saleLineId, medicineId: 'med-1', batchId: 'batch-1', quantity }] });

    beforeEach(() => {
      vi.mocked(repo.findSaleById).mockResolvedValue(sale as never);
      vi.mocked(repo.returnLinesOfSale).mockResolvedValue([{ saleLineId: 'line-1', medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }]);
      vi.mocked(repo.changeStock).mockResolvedValue(30);
      vi.mocked(repo.createReturn).mockResolvedValue({ id: 'ret-1', returnNumber: 'R-1', createdAt: new Date(), lines: [] } as never);
    });

    it('refuses to return more than was sold less what came back already', async () => {
      await expect(pharmacyService.createReturn(pharmacist, body(4))).rejects.toMatchObject({ code: 'RETURN_OVER_SOLD' });
    });

    it('refunds the share of the line total and puts unexpired stock back', async () => {
      await pharmacyService.createReturn(pharmacist, body(3));
      expect(vi.mocked(repo.createReturn).mock.calls[0]![1][0]).toMatchObject({ quantity: 3, refundMinor: 6300 });
      expect(repo.changeStock).toHaveBeenCalledWith('med-1', 'batch-1', 3, expect.anything());
    });

    it('records the refund but keeps expired stock off the shelf', async () => {
      vi.mocked(repo.findSaleById).mockResolvedValue({ ...sale, lines: [{ ...sale.lines[0]!, batch: { batchNumber: 'B-1', expiryDate: new Date(Date.now() - 86_400_000) } }] } as never);
      await pharmacyService.createReturn(pharmacist, body(1));
      expect(vi.mocked(repo.createReturn).mock.calls[0]![1][0]).toMatchObject({ refundMinor: 2100 });
      expect(repo.changeStock).not.toHaveBeenCalled();
    });
  });

  describe('returns: limits by sale line, one at a time per sale', () => {
    const line = (id: string, quantity: number) => ({
      id,
      medicineId: 'med-1',
      batchId: 'batch-1',
      quantity,
      unitPriceMinor: 1000,
      totalMinor: quantity * 1000,
      medicine: { name: 'Paracetamol', code: 'PCM' },
      batch: { batchNumber: 'B-1', expiryDate: new Date(Date.now() + 86_400_000 * 90) },
    });
    const sale = { id: 'sale-1', saleNumber: 'PHS-1', patientId: 'patient-1', billId: null, lines: [line('l1', 2), line('l2', 3)] };
    const item = (quantity: number, saleLineId: string | null = null) => ({ saleLineId, medicineId: 'med-1', batchId: 'batch-1', quantity });

    beforeEach(() => {
      vi.mocked(repo.findSaleById).mockResolvedValue(sale as never);
      vi.mocked(repo.returnLinesOfSale).mockResolvedValue([]);
      vi.mocked(repo.changeStock).mockResolvedValue(10);
      vi.mocked(repo.createReturn).mockResolvedValue({ id: 'ret-1', returnNumber: 'R-1', createdAt: new Date(), lines: [] } as never);
    });

    it('locks the sale before reading what was returned', async () => {
      const order: string[] = [];
      vi.mocked(repo.lockSale).mockImplementationOnce(async () => (order.push('lock'), true));
      vi.mocked(repo.returnLinesOfSale).mockImplementationOnce(async () => (order.push('read'), []));
      await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'Not needed', items: [item(1)] });
      expect(order).toEqual(['lock', 'read']);
      expect(repo.lockSale).toHaveBeenCalledWith(pharmacist.user.branchId, 'sale-1', tx);
    });

    it('is not found when the sale cannot be locked in this branch', async () => {
      vi.mocked(repo.lockSale).mockResolvedValueOnce(false);
      await expect(pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(1)] })).rejects.toMatchObject({ status: 404 });
      expect(repo.createReturn).not.toHaveBeenCalled();
    });

    it('counts the whole sold quantity when two lines have the same medicine and batch', async () => {
      await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'Not needed', items: [item(4)] });
      const lines = vi.mocked(repo.createReturn).mock.calls[0]![1];
      expect(lines).toEqual([expect.objectContaining({ saleLineId: 'l1', quantity: 2, refundMinor: 2000 }), expect.objectContaining({ saleLineId: 'l2', quantity: 2, refundMinor: 2000 })]);
      await expect(pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(6)] })).rejects.toMatchObject({ code: 'RETURN_OVER_SOLD' });
    });

    it('keys the limit by the sale line when one is named', async () => {
      vi.mocked(repo.returnLinesOfSale).mockResolvedValue([{ saleLineId: 'l2', medicineId: 'med-1', batchId: 'batch-1', quantity: 3 }]);
      await expect(pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(1, 'l2')] })).rejects.toMatchObject({ code: 'RETURN_OVER_SOLD' });
      await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(2, 'l1')] });
      expect(vi.mocked(repo.createReturn).mock.calls[0]![1]).toEqual([expect.objectContaining({ saleLineId: 'l1', quantity: 2 })]);
    });

    it('a counter sale return is refunded by the cashier, not the running bill', async () => {
      const ret = await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(1)] });
      expect(ret.refundTo).toBe('CASHIER');
      expect(billingService.changeRunningBill).not.toHaveBeenCalled();
    });

    it('a ward return on an indent comes off the draft running bill', async () => {
      vi.mocked(repo.findSaleById).mockResolvedValue({ ...sale, billId: 'run-bill-1' } as never);
      vi.mocked(repo.findIndentBySaleId).mockResolvedValueOnce({ id: 'ind-1', indentNumber: 'PH-IND-1', admissionId: 'adm-1' });
      const ret = await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'Stopped', items: [item(3)] });
      expect(ret.refundTo).toBe('RUNNING_BILL');
      expect(billingService.changeRunningBill).toHaveBeenCalledWith(
        pharmacist,
        'run-bill-1',
        expect.objectContaining({ credit: [{ code: 'PCM', unitPriceMinor: 1000, quantity: 2 }, { code: 'PCM', unitPriceMinor: 1000, quantity: 1 }] }),
        tx,
      );
    });

    it('a ward return after the bill is final is refunded by the cashier', async () => {
      vi.mocked(repo.findSaleById).mockResolvedValue({ ...sale, billId: 'run-bill-1' } as never);
      vi.mocked(repo.findIndentBySaleId).mockResolvedValueOnce({ id: 'ind-1', indentNumber: 'PH-IND-1', admissionId: 'adm-1' });
      vi.mocked(billingService.changeRunningBill).mockResolvedValueOnce(false);
      expect((await pharmacyService.createReturn(pharmacist, { saleId: 'sale-1', reason: 'x', items: [item(1)] })).refundTo).toBe('CASHIER');
    });
  });

  describe('returnedPerLine', () => {
    const lines = [
      { id: 'l1', medicineId: 'm', batchId: 'b', quantity: 2 },
      { id: 'l2', medicineId: 'm', batchId: 'b', quantity: 3 },
    ];
    it('fills older returns without a line over the matching lines in order', () => {
      expect([...returnedPerLine(lines, [{ saleLineId: null, medicineId: 'm', batchId: 'b', quantity: 4 }]).values()]).toEqual([2, 2]);
    });
    it('counts named lines first', () => {
      const out = returnedPerLine(lines, [
        { saleLineId: null, medicineId: 'm', batchId: 'b', quantity: 1 },
        { saleLineId: 'l1', medicineId: 'm', batchId: 'b', quantity: 2 },
      ]);
      expect([...out.values()]).toEqual([2, 1]);
    });
  });

  describe("expiry uses the hospital's date, not the server's", () => {
    afterEach(() => vi.useRealTimers());
    const medicine = { id: 'med-1', code: 'MED-1', name: 'Amoxicillin', genericName: null, isActive: true, priceMinor: 100, taxPercent: 0, quantityOnHand: 50, reorderLevel: 0 };
    const sell = () => pharmacyService.createSale(pharmacist, { patientId: null, note: null, allergyOverrideReason: null, prescriberName: null, prescriberRegistrationNumber: null, items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }] });

    beforeEach(() => {
      vi.mocked(repo.findMedicineById).mockResolvedValue(medicine as never);
      vi.mocked(repo.findBatchById).mockResolvedValue({ id: 'batch-1', medicineId: 'med-1', batchNumber: 'B-1', expiryDate: new Date('2026-11-12T00:00:00Z'), quantity: 5 } as never);
      vi.mocked(repo.changeStock).mockResolvedValue(4);
      vi.mocked(repo.createSale).mockResolvedValue({ id: 'sale-1' } as never);
      vi.mocked(repo.findSaleById).mockResolvedValue({ id: 'sale-1', saleNumber: 'S', patientId: null, createdAt: new Date(), lines: [] } as never);
    });

    it('refuses a batch that expired yesterday in India though it is still that day in UTC', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-12T20:00:00Z')); // 13 Nov 01:30 in Kolkata
      await expect(sell()).rejects.toMatchObject({ code: 'EXPIRED_BATCH' });
    });

    it('sells a batch that expires today where the hospital is', async () => {
      const { settingsService } = await import('../settings/index.ts');
      vi.mocked(settingsService.getHospitalSummary).mockResolvedValueOnce({ timezone: 'America/New_York' } as never);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T02:00:00Z')); // still 12 Nov in New York
      await expect(sell()).resolves.toBeDefined();
    });

    it("lists batches against the hospital's date", async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-12T20:00:00Z'));
      vi.mocked(repo.listBatches).mockResolvedValue({
        rows: [{ id: 'b', medicineId: 'm', medicine: { name: 'A', code: 'A' }, batchNumber: 'B', expiryDate: new Date('2026-11-12T00:00:00Z'), quantity: 1, unitCostMinor: 0, mrpMinor: 0, receivedAt: new Date() }],
        total: 1,
      } as never);
      const page = await pharmacyService.listBatches(pharmacist, { page: 1, pageSize: 25 } as never);
      expect(repo.listBatches).toHaveBeenCalledWith(pharmacist.user.branchId, expect.anything(), new Date('2026-11-13T00:00:00Z'));
      expect(page.data[0]).toMatchObject({ isExpired: true, isNearExpiry: false });
    });
  });

  describe('ward indents', () => {
    const med = { id: 'med-1', code: 'PCM', name: 'Paracetamol', genericName: 'Paracetamol', form: 'Tablet', strength: null, unit: 'tab', isActive: true, priceMinor: 200, taxPercent: 5, quantityOnHand: 30, reorderLevel: 0 };
    const indent = (over: object = {}) => ({
      id: 'ind-1',
      indentNumber: 'PH-IND-1',
      admissionId: 'adm-1',
      admissionNumber: 'IPD-1',
      patientId: 'patient-1',
      wardName: 'Ward A',
      bedCode: 'A-01',
      status: 'REQUESTED',
      note: null,
      saleId: null,
      dispensedAt: null,
      dispensedBy: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      version: 1,
      createdAt: new Date(),
      createdBy: 'nurse-1',
      lines: [{ id: 'il-1', medicineId: 'med-1', quantity: 10, dispensedQuantity: 0, note: null, medicine: med }],
      ...over,
    });
    const dispense = (quantity: number, extra: object = {}) => pharmacyService.dispenseIndent(pharmacist, 'ind-1', { version: 1, note: null, allergyOverrideReason: null, prescriberName: null, prescriberRegistrationNumber: null, items: [{ indentLineId: 'il-1', quantity }], ...extra });
    const nurse = makeCtx(['pharmacy.indents.read', 'pharmacy.indents.create']);

    beforeEach(async () => {
      const { ipdService } = await import('../ipd/index.ts');
      const { patientsService } = await import('../patients/index.ts');
      vi.mocked(ipdService.admissionBrief).mockResolvedValue({ id: 'adm-1', admissionNumber: 'IPD-1', patientId: 'patient-1', billId: 'run-bill-1', status: 'ADMITTED', wardName: 'Ward A', bedCode: 'A-01' } as never);
      vi.mocked(patientsService.allergies).mockResolvedValue([]);
      vi.mocked(repo.findIndentById).mockResolvedValue(indent() as never);
      vi.mocked(repo.findMedicineById).mockResolvedValue(med as never);
      vi.mocked(repo.findBatchById).mockImplementation(async (_b, id) => ({ id, medicineId: 'med-1', batchNumber: id, expiryDate: new Date(Date.now() + 86_400_000 * 60), quantity: 20 }) as never);
      vi.mocked(repo.findAvailableBatchesForMedicine).mockResolvedValue([
        { id: 'b-soon', quantity: 4 },
        { id: 'b-later', quantity: 20 },
      ] as never);
      vi.mocked(repo.changeStock).mockResolvedValue(20);
      vi.mocked(repo.claimIndent).mockResolvedValue(true);
      vi.mocked(billingService.changeRunningBill).mockResolvedValue(true);
    });

    it('raises an indent for an admitted patient with the ward and bed', async () => {
      vi.mocked(repo.findMedicinesByIds).mockResolvedValue([med] as never);
      vi.mocked(repo.createIndent).mockResolvedValue({ id: 'ind-1' } as never);
      await pharmacyService.createIndent(nurse, { admissionId: 'adm-1', note: null, lines: [{ medicineId: 'med-1', quantity: 10, note: null }] });
      expect(vi.mocked(repo.createIndent).mock.calls[0]![0]).toMatchObject({ indentNumber: 'PHARMACY_INDENT-0001', admissionId: 'adm-1', patientId: 'patient-1', wardName: 'Ward A', bedCode: 'A-01' });
      expect(vi.mocked(auditService.record).mock.calls.at(-1)![1]).toMatchObject({ patientId: 'patient-1' });
    });

    it('refuses an indent once the patient is discharged', async () => {
      const { ipdService } = await import('../ipd/index.ts');
      vi.mocked(ipdService.admissionBrief).mockResolvedValueOnce({ status: 'DISCHARGED' } as never);
      await expect(pharmacyService.createIndent(nurse, { admissionId: 'adm-1', note: null, lines: [{ medicineId: 'med-1', quantity: 1, note: null }] })).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
    });

    it('dispenses first expiry first and adds the cost to the running bill', async () => {
      await dispense(10);
      expect(repo.claimIndent).toHaveBeenCalledWith('ind-1', 1, expect.objectContaining({ status: 'DISPENSED' }), tx);
      expect(repo.changeStock).toHaveBeenNthCalledWith(1, 'med-1', 'b-soon', -4, tx);
      expect(repo.changeStock).toHaveBeenNthCalledWith(2, 'med-1', 'b-later', -6, tx);
      expect(billingService.changeRunningBill).toHaveBeenCalledWith(
        pharmacist,
        'run-bill-1',
        expect.objectContaining({ add: [expect.objectContaining({ code: 'PCM', quantity: 4, unitPriceMinor: 200, tax: { name: 'GST 5%', rateBasisPoints: 500 } }), expect.objectContaining({ quantity: 6 })] }),
        tx,
      );
      expect(vi.mocked(repo.createSale).mock.calls[0]![0]).toMatchObject({ billId: 'run-bill-1', patientId: 'patient-1', totalMinor: 2100 });
      expect(repo.setIndentLineDispensed).toHaveBeenCalledWith('il-1', 10, tx);
    });

    it('can dispense part of an indent, but never more than was asked for', async () => {
      await dispense(3);
      expect(repo.setIndentLineDispensed).toHaveBeenCalledWith('il-1', 3, tx);
      await expect(dispense(11)).rejects.toMatchObject({ code: 'OVER_INDENT' });
    });

    it('refuses when there is not enough stock in date', async () => {
      vi.mocked(repo.findAvailableBatchesForMedicine).mockResolvedValue([{ id: 'b-soon', quantity: 4 }] as never);
      await expect(dispense(5)).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
      expect(billingService.changeRunningBill).not.toHaveBeenCalled();
    });

    it('stops at a recorded allergy until a reason is given', async () => {
      const { patientsService } = await import('../patients/index.ts');
      vi.mocked(patientsService.allergies).mockResolvedValue(['paracetamol']);
      await expect(dispense(2)).rejects.toMatchObject({ code: 'ALLERGY_WARNING' });
      expect(repo.changeStock).not.toHaveBeenCalled();
      await dispense(2, { allergyOverrideReason: 'Doctor confirmed' });
      expect(repo.changeStock).toHaveBeenCalled();
    });

    it('cannot be dispensed twice: a lost claim is refused in words', async () => {
      vi.mocked(repo.claimIndent).mockResolvedValueOnce(false);
      vi.mocked(repo.findIndentById).mockResolvedValueOnce(indent() as never).mockResolvedValueOnce(indent({ status: 'DISPENSED', version: 2 }) as never);
      await expect(dispense(2)).rejects.toMatchObject({ code: 'INDENT_NOT_OPEN' });
      expect(repo.changeStock).not.toHaveBeenCalled();
    });

    it('refuses when the running bill is already final', async () => {
      vi.mocked(billingService.changeRunningBill).mockResolvedValueOnce(false);
      await expect(dispense(2)).rejects.toMatchObject({ code: 'BILL_NOT_DRAFT' });
      expect(repo.createSale).not.toHaveBeenCalled();
    });

    it('refuses after discharge', async () => {
      const { ipdService } = await import('../ipd/index.ts');
      vi.mocked(ipdService.admissionBrief).mockResolvedValueOnce({ status: 'DISCHARGED', billId: 'run-bill-1' } as never);
      await expect(dispense(2)).rejects.toMatchObject({ code: 'ADMISSION_NOT_ACTIVE' });
    });

    it('the ward withdraws an open indent with a reason', async () => {
      await pharmacyService.cancelIndent(nurse, 'ind-1', { version: 1, reason: 'Medicine stopped' });
      expect(repo.claimIndent).toHaveBeenCalledWith('ind-1', 1, expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Medicine stopped' }), tx);
      vi.mocked(repo.findIndentById).mockResolvedValueOnce(indent({ status: 'DISPENSED' }) as never);
      await expect(pharmacyService.cancelIndent(nurse, 'ind-1', { version: 1, reason: 'x' })).rejects.toMatchObject({ code: 'INDENT_NOT_OPEN' });
    });

    it('audits a read of the indent with the patient', async () => {
      await pharmacyService.getIndent(pharmacist, 'ind-1');
      expect(vi.mocked(auditService.record).mock.calls.at(-1)![1]).toMatchObject({ action: 'read', patientId: 'patient-1' });
    });
  });
});
