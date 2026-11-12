import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() } }));
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map([['doc-1', 'Dr Doctor']])) } }));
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
  },
}));
vi.mock('../billing/index.ts', () => ({
  billingService: {
    createSaleBill: vi.fn(async () => 'bill-1'),
    billNumber: vi.fn(async () => 'BILL-0001'),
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
    findMedicinesByIds: vi.fn(),
    createMedicine: vi.fn(),
    updateMedicine: vi.fn(),
    listBatches: vi.fn(),
    findBatchById: vi.fn(),
    createBatch: vi.fn(),
    changeStock: vi.fn(async () => 0),
    returnedBySaleLine: vi.fn(async () => new Map()),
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
    overviewStats: vi.fn(),
  },
}));

const { pharmacyService, allocateFirstExpiry, allergyMatches } = await import('./pharmacy.service.ts');
const { pharmacyRepository: repo } = await import('./pharmacy.repository.ts');
const { auditService } = await import('../../audit/index.ts');
const { billingService } = await import('../billing/index.ts');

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
        pharmacyService.createSale(pharmacist, { patientId: 'patient-1', note: null, allergyOverrideReason: null, items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }] }),
      ).rejects.toMatchObject({ code: 'ALLERGY_WARNING' });
    });

    it('sells to a walk-in customer without a bill', async () => {
      await pharmacyService.createSale(pharmacist, { patientId: null, note: null, allergyOverrideReason: null, items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 1 }] });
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
      vi.mocked(repo.returnedBySaleLine).mockResolvedValue(new Map([['med-1:batch-1', 3]]));
      const sale = await pharmacyService.getSale(pharmacist, 'sale-1');
      expect(sale.lines.map((l) => l.returnedQuantity)).toEqual([2, 1]);
    });
  });

  describe('createReturn', () => {
    const sale = {
      id: 'sale-1',
      saleNumber: 'PHS-0001',
      patientId: 'patient-1',
      lines: [{ medicineId: 'med-1', batchId: 'batch-1', quantity: 4, totalMinor: 8400, medicine: { name: 'Paracetamol' }, batch: { batchNumber: 'B-1', expiryDate: new Date(Date.now() + 86_400_000 * 90) } }],
    };
    const body = (quantity: number) => ({ saleId: 'sale-1', reason: 'Course changed', items: [{ medicineId: 'med-1', batchId: 'batch-1', quantity }] });

    beforeEach(() => {
      vi.mocked(repo.findSaleById).mockResolvedValue(sale as never);
      vi.mocked(repo.returnedBySaleLine).mockResolvedValue(new Map([['med-1:batch-1', 1]]));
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
});
