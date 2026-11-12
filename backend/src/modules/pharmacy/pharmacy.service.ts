import { randomUUID } from 'node:crypto';
import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { inventoryService } from '../inventory/index.ts';
import { opdService } from '../opd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { pharmacyRepository as repo } from './pharmacy.repository.ts';
import type {
  CreateAdjustmentBody,
  CreateMedicineBody,
  CreatePurchaseBody,
  CreateReturnBody,
  CreateSaleBody,
  DispensePrescriptionBody,
  ListBatchesQuery,
  ListMedicinesQuery,
  ListPurchasesQuery,
  ListSalesQuery,
  UpdateMedicineBody,
} from './pharmacy.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

export function allocateFirstExpiry(batches: { id: string; quantity: number }[], quantity: number) {
  const takes: { batchId: string; quantity: number }[] = [];
  let left = quantity;
  for (const batch of batches) {
    if (left === 0) break;
    const take = Math.min(batch.quantity, left);
    if (take > 0) {
      takes.push({ batchId: batch.id, quantity: take });
      left -= take;
    }
  }
  return left === 0 ? takes : null;
}

// A basic drug-allergy check: the medicine's name or generic name contains an allergen recorded
// for the patient. A full interaction check is Later.
export function allergyMatches(allergies: string[], medicine: { name: string; genericName: string | null }) {
  const names = [medicine.name, medicine.genericName ?? ''].map((n) => n.toLowerCase());
  return allergies.map((a) => a.trim()).filter((a) => a !== '' && names.some((n) => n.includes(a.toLowerCase())));
}

type SaleItem = { medicineId: string; batchId: string; quantity: number; prescriptionItemId?: string | null; substitutionReason?: string | null };

// The lines of a dispense or counter sale, inside the caller's transaction. Each line is priced
// from the medicine master and keeps that price and tax; expired batches are refused; a recorded
// drug allergy stops the sale until a reason is given; stock is taken with conditional updates
// so two counters can never sell the same units.
async function sellLines(
  ctx: AuthedContext,
  items: SaleItem[],
  opts: { allergies: string[]; allergyOverrideReason: string | null; movementType: 'DISPENSE' | 'SALE'; referenceId: string; referenceNumber: string; note: string },
  tx: Db,
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const picked = [];
  for (const item of items) {
    const medicine = await repo.findMedicineById(ctx.user.branchId, item.medicineId, tx);
    if (!medicine || !medicine.isActive) throw businessRule('INVALID_MEDICINE', 'One of the medicines is inactive or not found.');
    const batch = await repo.findBatchById(ctx.user.branchId, item.batchId, tx);
    if (!batch || batch.medicineId !== medicine.id) throw businessRule('INVALID_BATCH', `Choose a batch of ${medicine.name}.`);
    if (batch.expiryDate < today) {
      throw businessRule('EXPIRED_BATCH', `Batch ${batch.batchNumber} of ${medicine.name} expired on ${batch.expiryDate.toISOString().slice(0, 10)}. Expired stock is never sold.`);
    }
    picked.push({ item, medicine, batch });
  }

  const allergyWarnings = picked
    .map(({ medicine }) => ({ medicineId: medicine.id, medicine: medicine.name, allergens: allergyMatches(opts.allergies, medicine) }))
    .filter((w) => w.allergens.length > 0);
  if (allergyWarnings.length > 0 && !opts.allergyOverrideReason) {
    const list = allergyWarnings.map((w) => `${w.medicine} (${w.allergens.join(', ')})`).join('; ');
    throw businessRule('ALLERGY_WARNING', `The patient has a recorded allergy that matches: ${list}. Check with the doctor, then give the reason to dispense anyway.`, { allergyWarnings });
  }

  let subtotalMinor = 0;
  let taxMinor = 0;
  const saleLines = [];
  const billItems = [];
  for (const { item, medicine, batch } of picked) {
    const balance = await repo.changeStock(medicine.id, batch.id, -item.quantity, tx);
    if (balance === null) {
      throw businessRule('INSUFFICIENT_STOCK', `Not enough ${medicine.name} in batch ${batch.batchNumber}: ${batch.quantity} left, ${item.quantity} asked for.`);
    }
    const gross = item.quantity * medicine.priceMinor;
    const lineTax = Math.round((gross * medicine.taxPercent) / 100);
    subtotalMinor += gross;
    taxMinor += lineTax;
    saleLines.push({
      ...scope(ctx),
      medicineId: medicine.id,
      batchId: batch.id,
      prescriptionItemId: item.prescriptionItemId ?? null,
      quantity: item.quantity,
      unitPriceMinor: medicine.priceMinor,
      taxPercent: medicine.taxPercent,
      taxMinor: lineTax,
      totalMinor: gross + lineTax,
      substitutionReason: item.substitutionReason ?? null,
    });
    billItems.push({
      code: medicine.code,
      name: medicine.name,
      category: 'PHARMACY',
      quantity: item.quantity,
      unitPriceMinor: medicine.priceMinor,
      taxName: medicine.taxPercent > 0 ? `GST ${medicine.taxPercent}%` : null,
      taxRateBasisPoints: medicine.taxPercent * 100,
      taxMinor: lineTax,
      totalMinor: gross + lineTax,
    });
    await repo.createMovement(
      {
        ...scope(ctx),
        medicineId: medicine.id,
        batchId: batch.id,
        type: opts.movementType,
        quantity: -item.quantity,
        balanceAfter: balance,
        referenceId: opts.referenceId,
        referenceNumber: opts.referenceNumber,
        note: opts.note,
        createdBy: ctx.user.id,
      },
      tx,
    );
    if (balance <= medicine.reorderLevel) {
      await publish(
        ctx,
        { name: 'PharmacyStockLow', medicineId: medicine.id, medicineName: medicine.name, currentStock: balance, reorderLevel: medicine.reorderLevel, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId },
        tx,
      );
    }
  }
  return { saleLines, billItems, subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor, allergyWarnings };
}

const allergyNote = (warnings: { medicine: string; allergens: string[] }[], reason: string | null) =>
  warnings.length > 0 ? `; given despite recorded allergy (${warnings.map((w) => w.allergens.join(', ')).join('; ')}): ${reason}` : '';

export const pharmacyService = {
  // ---- For reports (read-only aggregates, no patient data) ----

  // Completed sales and returns in [start, end), and what sold most.
  async salesSummary(ctx: AuthedContext, range: { start: Date; end: Date }, limit = 200) {
    const [totals, byMedicine] = await Promise.all([repo.salesTotals(ctx.user.branchId, range), repo.salesByMedicine(ctx.user.branchId, range, limit)]);
    const salesMinor = Number(totals.total);
    const returnsMinor = Number(totals.returns);
    return {
      saleCount: Number(totals.count),
      salesMinor,
      taxMinor: Number(totals.tax),
      returnsMinor,
      netMinor: salesMinor - returnsMinor,
      byMedicine: byMedicine.map((m) => ({ medicineId: m.medicineId, code: m.code, name: m.name, quantity: Number(m.quantity), totalMinor: Number(m.total) })),
    };
  },

  // Stock on hand now, at cost and MRP; `today` is the hospital's date, for what has expired.
  async stockValue(ctx: AuthedContext, today: string) {
    const row = await repo.stockValue(ctx.user.branchId, today);
    return { batchCount: Number(row.batches), costValueMinor: Number(row.cost ?? 0), mrpValueMinor: Number(row.mrp ?? 0), expiredCostValueMinor: Number(row.expired ?? 0) };
  },

  // ---- Overview -------------------------------------------------------------

  async getOverview(ctx: AuthedContext) {
    return repo.overviewStats(ctx.user.branchId);
  },

  // ---- Medicines ------------------------------------------------------------

  async listMedicines(ctx: AuthedContext, query: ListMedicinesQuery) {
    const { rows, total } = await repo.listMedicines(ctx.user.branchId, query);
    const data = rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      genericName: r.genericName,
      category: r.category,
      form: r.form,
      strength: r.strength,
      unit: r.unit,
      priceMinor: r.priceMinor,
      taxPercent: r.taxPercent,
      reorderLevel: r.reorderLevel,
      quantityOnHand: r.quantityOnHand,
      isActive: r.isActive,
      batchesCount: r._count.batches,
    }));
    return toPage(data, total, query);
  },

  async getMedicine(ctx: AuthedContext, id: string, db: Db = prisma) {
    const medicine = await repo.findMedicineById(ctx.user.branchId, id, db);
    if (!medicine) throw notFound('Medicine');

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in30Days = new Date(today);
    in30Days.setDate(in30Days.getDate() + 30);

    return {
      id: medicine.id,
      code: medicine.code,
      name: medicine.name,
      genericName: medicine.genericName,
      category: medicine.category,
      form: medicine.form,
      strength: medicine.strength,
      unit: medicine.unit,
      priceMinor: medicine.priceMinor,
      taxPercent: medicine.taxPercent,
      reorderLevel: medicine.reorderLevel,
      quantityOnHand: medicine.quantityOnHand,
      isActive: medicine.isActive,
      batchesCount: medicine.batches.length,
      version: medicine.version,
      batches: medicine.batches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString().slice(0, 10),
        quantity: b.quantity,
        unitCostMinor: b.unitCostMinor,
        mrpMinor: b.mrpMinor,
        receivedAt: b.receivedAt.toISOString(),
        isExpired: b.expiryDate < today,
        isNearExpiry: b.expiryDate >= today && b.expiryDate <= in30Days,
      })),
    };
  },

  async createMedicine(ctx: AuthedContext, input: CreateMedicineBody) {
    const existing = await repo.findMedicineByCode(ctx.user.branchId, input.code);
    if (existing) {
      throw conflict(`A medicine with code '${input.code}' already exists in this pharmacy.`);
    }

    return prisma.$transaction(async (tx) => {
      const medicine = await repo.createMedicine(
        {
          ...scope(ctx),
          ...stamp(ctx),
          ...input,
          quantityOnHand: 0,
        },
        tx,
      );

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_medicine',
          entityId: medicine.id,
          summary: `Added medicine ${medicine.name} (${medicine.code})`,
        },
        tx,
      );

      return {
        id: medicine.id,
        code: medicine.code,
        name: medicine.name,
        genericName: medicine.genericName,
        category: medicine.category,
        form: medicine.form,
        strength: medicine.strength,
        unit: medicine.unit,
        priceMinor: medicine.priceMinor,
        taxPercent: medicine.taxPercent,
        reorderLevel: medicine.reorderLevel,
        quantityOnHand: medicine.quantityOnHand,
        isActive: medicine.isActive,
        batchesCount: 0,
        version: medicine.version,
        batches: [],
      };
    });
  },

  async updateMedicine(ctx: AuthedContext, id: string, input: UpdateMedicineBody) {
    const existing = await repo.findMedicineById(ctx.user.branchId, id);
    if (!existing) throw notFound('Medicine');
    assertVersion('pharmacy_medicine', existing, input.version);

    return prisma.$transaction(async (tx) => {
      const { version, ...data } = input;
      const updated = await repo.updateMedicine(id, { ...data, updatedBy: ctx.user.id }, version, tx);

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'pharmacy_medicine',
          entityId: updated.id,
          summary: `Updated medicine ${updated.name} (${updated.code})`,
        },
        tx,
      );

      return this.getMedicine(ctx, id, tx);
    });
  },

  // ---- Batches --------------------------------------------------------------

  async listBatches(ctx: AuthedContext, query: ListBatchesQuery) {
    const { rows, total } = await repo.listBatches(ctx.user.branchId, query);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in30Days = new Date(today);
    in30Days.setDate(in30Days.getDate() + 30);

    const data = rows.map((b) => ({
      id: b.id,
      medicineId: b.medicineId,
      medicineName: b.medicine.name,
      medicineCode: b.medicine.code,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate.toISOString().slice(0, 10),
      quantity: b.quantity,
      unitCostMinor: b.unitCostMinor,
      mrpMinor: b.mrpMinor,
      receivedAt: b.receivedAt.toISOString(),
      isExpired: b.expiryDate < today,
      isNearExpiry: b.expiryDate >= today && b.expiryDate <= in30Days,
    }));

    return toPage(data, total, query);
  },

  // ---- Purchases (GRN) ------------------------------------------------------

  async listPurchases(ctx: AuthedContext, query: ListPurchasesQuery) {
    const { rows, total } = await repo.listPurchases(ctx.user.branchId, query);
    const supplierIds = [...new Set(rows.map((r) => r.supplierId))];
    const suppliers = await Promise.all(
      supplierIds.map((id) => inventoryService.findSupplier(ctx.user.hospitalId, id)),
    );
    const supplierMap = new Map(suppliers.filter((s): s is NonNullable<typeof s> => Boolean(s)).map((s) => [s.id, s.name]));

    const data = rows.map((r) => ({
      id: r.id,
      purchaseNumber: r.purchaseNumber,
      supplierId: r.supplierId,
      supplierName: supplierMap.get(r.supplierId) ?? 'Supplier',
      supplierInvoiceNumber: r.supplierInvoiceNumber,
      invoiceDate: r.invoiceDate ? r.invoiceDate.toISOString().slice(0, 10) : null,
      receivedAt: r.receivedAt.toISOString(),
      totalMinor: r.totalMinor,
      lineCount: r._count.lines,
    }));

    return toPage(data, total, query);
  },

  async getPurchase(ctx: AuthedContext, id: string, db: Db = prisma) {
    const purchase = await repo.findPurchaseById(ctx.user.branchId, id, db);
    if (!purchase) throw notFound('Pharmacy purchase');

    const supplier = await inventoryService.findSupplier(ctx.user.hospitalId, purchase.supplierId, db);

    return {
      id: purchase.id,
      purchaseNumber: purchase.purchaseNumber,
      supplierId: purchase.supplierId,
      supplierName: supplier?.name ?? 'Supplier',
      supplierInvoiceNumber: purchase.supplierInvoiceNumber,
      invoiceDate: purchase.invoiceDate ? purchase.invoiceDate.toISOString().slice(0, 10) : null,
      receivedAt: purchase.receivedAt.toISOString(),
      totalMinor: purchase.totalMinor,
      note: purchase.note,
      lineCount: purchase.lines.length,
      lines: purchase.lines.map((l) => ({
        id: l.id,
        medicineId: l.medicineId,
        medicineName: l.medicine.name,
        batchNumber: l.batchNumber,
        expiryDate: l.expiryDate.toISOString().slice(0, 10),
        quantity: l.quantity,
        unitCostMinor: l.unitCostMinor,
        mrpMinor: l.mrpMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
    };
  },

  async createPurchase(ctx: AuthedContext, input: CreatePurchaseBody) {
    const supplier = await inventoryService.findSupplier(ctx.user.hospitalId, input.supplierId);
    if (!supplier || !supplier.isActive) {
      throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier from the central store list.');
    }

    const medicineIds = [...new Set(input.lines.map((l) => l.medicineId))];
    const medicines = await repo.findMedicinesByIds(ctx.user.branchId, medicineIds);
    if (medicines.length !== medicineIds.length) {
      throw businessRule('INVALID_MEDICINE', 'One or more selected medicines could not be found.');
    }

    return prisma.$transaction(async (tx) => {
      const purchaseNumber = await settingsService.nextId(ctx, 'pharmacy_purchase', tx);
      const totalMinor = input.lines.reduce((sum, l) => sum + l.quantity * l.unitCostMinor, 0);

      const purchase = await repo.createPurchase(
        {
          ...scope(ctx),
          ...stamp(ctx),
          purchaseNumber,
          supplierId: input.supplierId,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          invoiceDate: input.invoiceDate ? new Date(`${input.invoiceDate}T00:00:00.000Z`) : null,
          totalMinor,
          note: input.note,
        },
        input.lines.map((l) => ({
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          medicineId: l.medicineId,
          batchNumber: l.batchNumber,
          expiryDate: new Date(`${l.expiryDate}T00:00:00.000Z`),
          quantity: l.quantity,
          unitCostMinor: l.unitCostMinor,
          mrpMinor: l.mrpMinor,
          lineTotalMinor: l.quantity * l.unitCostMinor,
        })),
        tx,
      );

      // Create or increment batch, increment medicine stock, record movement
      for (const line of purchase.lines) {
        const batch = await repo.createBatch(
          {
            ...scope(ctx),
            ...stamp(ctx),
            medicineId: line.medicineId,
            batchNumber: line.batchNumber,
            expiryDate: line.expiryDate,
            quantity: line.quantity,
            unitCostMinor: line.unitCostMinor,
            mrpMinor: line.mrpMinor,
            purchaseId: purchase.id,
          },
          tx,
        );

        // The batch was just created with its quantity, so only the medicine's total goes up.
        const newStock = (await repo.changeStock(line.medicineId, null, line.quantity, tx))!;

        await repo.createMovement(
          {
            ...scope(ctx),
            medicineId: line.medicineId,
            batchId: batch.id,
            type: 'RECEIPT',
            quantity: line.quantity,
            balanceAfter: newStock,
            referenceId: purchase.id,
            referenceNumber: purchaseNumber,
            note: `GRN from ${supplier.name}`,
            createdBy: ctx.user.id,
          },
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_purchase',
          entityId: purchase.id,
          summary: `Received pharmacy GRN ${purchaseNumber} from ${supplier.name} (${purchase.lines.length} lines, ₹${(totalMinor / 100).toFixed(2)})`,
        },
        tx,
      );

      // Read inside the transaction: the purchase is not committed yet.
      return this.getPurchase(ctx, purchase.id, tx);
    });
  },

  // ---- Adjustments ----------------------------------------------------------

  async createAdjustment(ctx: AuthedContext, input: CreateAdjustmentBody) {
    const medicine = await repo.findMedicineById(ctx.user.branchId, input.medicineId);
    if (!medicine) throw notFound('Medicine');

    let batch = null;
    if (input.batchId) {
      batch = await repo.findBatchById(ctx.user.branchId, input.batchId);
      if (!batch || batch.medicineId !== medicine.id) {
        throw businessRule('INVALID_BATCH', 'The specified batch does not belong to this medicine.');
      }
    }

    if (input.kind === 'REMOVE' || input.kind === 'WRITE_OFF_EXPIRED') {
      if (input.quantityChange >= 0) {
        throw businessRule('INVALID_QUANTITY', 'Quantity change for removal must be negative.');
      }
      const absChange = Math.abs(input.quantityChange);
      if (batch && batch.quantity < absChange) {
        throw businessRule('INSUFFICIENT_BATCH_STOCK', `Batch has only ${batch.quantity} units, cannot remove ${absChange}.`);
      }
      if (medicine.quantityOnHand < absChange) {
        throw businessRule('INSUFFICIENT_STOCK', `Medicine has only ${medicine.quantityOnHand} units in stock.`);
      }
    }

    return prisma.$transaction(async (tx) => {
      const adjustmentNumber = await settingsService.nextId(ctx, 'pharmacy_adjustment', tx);

      const adj = await repo.createAdjustment(
        {
          ...scope(ctx),
          ...stamp(ctx),
          adjustmentNumber,
          medicineId: input.medicineId,
          batchId: input.batchId,
          kind: input.kind,
          reason: input.reason,
          quantityChange: input.quantityChange,
          note: input.note,
        },
        tx,
      );

      // A count sets the counted quantity (of the batch when given, else the medicine), so the
      // change is worked out from the stock as it is now, inside the transaction.
      let delta = input.quantityChange;
      if (input.kind === 'COUNT') {
        const current = batch
          ? (await repo.findBatchById(ctx.user.branchId, batch.id, tx))!.quantity
          : (await repo.findMedicineById(ctx.user.branchId, medicine.id, tx))!.quantityOnHand;
        delta = input.quantityChange - current;
      }
      const newTotalStock = await repo.changeStock(medicine.id, batch?.id ?? null, delta, tx);
      if (newTotalStock === null) throw businessRule('INSUFFICIENT_STOCK', `There is not enough stock of ${medicine.name} to remove ${Math.abs(delta)}.`);

      await repo.createMovement(
        {
          ...scope(ctx),
          medicineId: medicine.id,
          batchId: input.batchId,
          type: 'ADJUSTMENT',
          quantity: delta,
          balanceAfter: newTotalStock,
          referenceId: adj.id,
          referenceNumber: adjustmentNumber,
          note: `${input.kind}: ${input.reason}`,
          createdBy: ctx.user.id,
        },
        tx,
      );

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_adjustment',
          entityId: adj.id,
          summary: `Stock adjustment ${adjustmentNumber} on ${medicine.name}: ${input.quantityChange > 0 ? '+' : ''}${input.quantityChange} (${input.kind})`,
        },
        tx,
      );

      // Low stock check
      if (newTotalStock <= medicine.reorderLevel) {
        await publish(
          ctx,
          {
            name: 'PharmacyStockLow',
            medicineId: medicine.id,
            medicineName: medicine.name,
            currentStock: newTotalStock,
            reorderLevel: medicine.reorderLevel,
            branchId: ctx.user.branchId,
            hospitalId: ctx.user.hospitalId,
          },
          tx,
        );
      }

      return {
        id: adj.id,
        adjustmentNumber: adj.adjustmentNumber,
        medicineId: adj.medicineId,
        medicineName: adj.medicine.name,
        batchId: adj.batchId,
        kind: adj.kind,
        reason: adj.reason,
        quantityChange: adj.quantityChange,
        note: adj.note,
        createdAt: adj.createdAt.toISOString(),
      };
    });
  },

  // ---- Prescriptions --------------------------------------------------------

  async listPrescriptions(ctx: AuthedContext, query: { doctorId?: string; date?: string; search?: string; page: number; pageSize: number }) {
    const { rows, total } = await opdService.listCompletedPrescriptions(ctx, query);
    const patientIds = [...new Set(rows.map((r) => r.patientId))];
    const doctorIds = [...new Set(rows.map((r) => r.doctorId))];

    const [patients, doctorNames] = await Promise.all([
      patientsService.briefs(ctx, patientIds),
      usersService.names(ctx, doctorIds),
    ]);

    // Check if sales exist for these visits to determine status
    const visitIds = rows.map((r) => r.id);
    const sales = await repo.findCompletedSalesForPrescriptions(ctx.user.branchId, visitIds);
    const dispensedVisitIds = new Set(sales.map((s) => s.prescriptionId));

    const data = rows.map((v) => {
      const p = patients.get(v.patientId);
      const isDispensed = dispensedVisitIds.has(v.id);

      return {
        visitId: v.id,
        visitNumber: v.visitNumber,
        patientId: v.patientId,
        patientName: p?.fullName ?? 'Unknown patient',
        uhid: p?.mrn ?? '',
        doctorId: v.doctorId,
        doctorName: doctorNames.get(v.doctorId) ?? 'Doctor',
        completedAt: v.completedAt!.toISOString(),
        itemCount: v.medicines.length,
        status: isDispensed ? ('DISPENSED' as const) : ('PENDING' as const),
      };
    });

    return toPage(data, total, query);
  },

  async getPrescription(ctx: AuthedContext, visitId: string) {
    const visit = await opdService.findCompletedVisit(ctx, visitId);
    if (!visit) throw notFound('Completed visit or prescription');

    const [patient, doctorNames, allergies] = await Promise.all([
      patientsService.brief(ctx, visit.patientId),
      usersService.names(ctx, [visit.doctorId]),
      patientsService.allergies(ctx, visit.patientId),
    ]);

    // Match each prescription item to medicines in stock
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in30Days = new Date(today);
    in30Days.setDate(in30Days.getDate() + 30);

    const items = await Promise.all(
      visit.medicines.map(async (item: { id: string; medicineId: string | null; medicine: string; dose: string; frequency: string; duration: string; instructions: string | null }) => {
        // Try to find matching medicine by medicineId or name
        let medicine = item.medicineId ? await repo.findMedicineById(ctx.user.branchId, item.medicineId) : null;
        if (!medicine) {
          const match = await repo.findMedicineByCode(ctx.user.branchId, item.medicine);
          if (match) {
            medicine = await repo.findMedicineById(ctx.user.branchId, match.id);
          }
        }

        const availableBatches = medicine
          ? medicine.batches.filter((b) => b.quantity > 0 && b.expiryDate >= today)
          : [];

        const availableStock = availableBatches.reduce((sum, b) => sum + b.quantity, 0);

        return {
          id: item.id,
          medicine: item.medicine,
          medicineId: medicine?.id ?? null,
          dose: item.dose,
          frequency: item.frequency,
          duration: item.duration,
          instructions: item.instructions,
          availableStock,
          availableBatches: availableBatches.map((b) => ({
            id: b.id,
            medicineId: medicine!.id,
            medicineName: medicine!.name,
            medicineCode: medicine!.code,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate.toISOString().slice(0, 10),
            quantity: b.quantity,
            unitCostMinor: b.unitCostMinor,
            mrpMinor: b.mrpMinor,
            receivedAt: b.receivedAt.toISOString(),
            isExpired: b.expiryDate < today,
            isNearExpiry: b.expiryDate >= today && b.expiryDate <= in30Days,
          })),
        };
      }),
    );

    // Compute age
    let age = 'Unknown';
    if (patient.dateOfBirth) {
      const birth = new Date(patient.dateOfBirth);
      const diffMs = Date.now() - birth.getTime();
      const years = Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000));
      age = `${years} y`;
    }

    return {
      visitId: visit.id,
      visitNumber: visit.visitNumber,
      patientId: visit.patientId,
      patientName: patient.fullName,
      uhid: patient.mrn,
      gender: patient.gender ?? 'OTHER',
      age,
      allergies,
      doctorId: visit.doctorId,
      doctorName: doctorNames.get(visit.doctorId) ?? 'Doctor',
      completedAt: visit.completedAt!.toISOString(),
      diagnosis: visit.diagnosis,
      items,
    };
  },

  // ---- Dispense Prescription ------------------------------------------------

  async dispense(ctx: AuthedContext, input: DispensePrescriptionBody) {
    const visit = await opdService.findCompletedVisit(ctx, input.visitId);
    if (!visit) throw notFound('Prescription visit');
    if (visit.patientId !== input.patientId) {
      throw businessRule('PATIENT_MISMATCH', 'Prescription does not belong to the selected patient.');
    }
    // A line given in place of the prescribed medicine records why.
    const prescribed = new Map(visit.medicines.map((m) => [m.id, m]));
    for (const item of input.items) {
      if (!item.prescriptionItemId) continue;
      const line = prescribed.get(item.prescriptionItemId);
      if (!line) throw businessRule('INVALID_PRESCRIPTION_LINE', 'A dispensed line does not belong to this prescription.');
      if (line.medicineId && line.medicineId !== item.medicineId && !item.substitutionReason) {
        throw businessRule('SUBSTITUTION_REASON_REQUIRED', `Give the reason for dispensing a different medicine in place of ${line.medicine}.`);
      }
    }

    const [patient, allergies] = await Promise.all([patientsService.brief(ctx, input.patientId), patientsService.allergies(ctx, input.patientId)]);

    return prisma.$transaction(async (tx) => {
      const saleNumber = await settingsService.nextId(ctx, 'pharmacy_sale', tx);
      const saleId = randomUUID();
      const lines = await sellLines(
        ctx,
        input.items,
        { allergies, allergyOverrideReason: input.allergyOverrideReason, movementType: 'DISPENSE', referenceId: saleId, referenceNumber: saleNumber, note: `Dispensed for prescription ${visit.visitNumber}` },
        tx,
      );
      const billId = await billingService.createSaleBill(ctx, { patientId: input.patientId, note: `Pharmacy sale ${saleNumber}`, items: lines.billItems }, tx);
      const sale = await repo.createSale(
        {
          ...scope(ctx),
          ...stamp(ctx),
          id: saleId,
          saleNumber,
          patientId: input.patientId,
          prescriptionId: input.visitId,
          billId,
          status: 'COMPLETED',
          subtotalMinor: lines.subtotalMinor,
          taxMinor: lines.taxMinor,
          totalMinor: lines.totalMinor,
          note: input.note,
        },
        lines.saleLines,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_sale',
          entityId: sale.id,
          patientId: input.patientId,
          summary: `Dispensed prescription ${visit.visitNumber} to ${patient.mrn} (${saleNumber}, ₹${(lines.totalMinor / 100).toFixed(2)})${allergyNote(lines.allergyWarnings, input.allergyOverrideReason)}`,
        },
        tx,
      );
      return this.getSale(ctx, sale.id, tx);
    });
  },

  // ---- Sales (Counter / Walk-in) --------------------------------------------

  async listSales(ctx: AuthedContext, query: ListSalesQuery) {
    const { rows, total } = await repo.listSales(ctx.user.branchId, query);
    const patientIds = rows.map((r) => r.patientId).filter((id): id is string => Boolean(id));
    const patients = await patientsService.briefs(ctx, patientIds);

    const data = rows.map((r) => {
      const p = r.patientId ? patients.get(r.patientId) : null;
      return {
        id: r.id,
        saleNumber: r.saleNumber,
        patientId: r.patientId,
        patientName: p?.fullName ?? 'Walk-in customer',
        uhid: p?.mrn ?? null,
        prescriptionId: r.prescriptionId,
        billId: r.billId,
        status: r.status,
        subtotalMinor: r.subtotalMinor,
        taxMinor: r.taxMinor,
        totalMinor: r.totalMinor,
        itemCount: r._count.lines,
        createdAt: r.createdAt.toISOString(),
      };
    });

    return toPage(data, total, query);
  },

  async getSale(ctx: AuthedContext, id: string, db: Db = prisma) {
    const sale = await repo.findSaleById(ctx.user.branchId, id, db);
    if (!sale) throw notFound('Pharmacy sale');

    const patient = sale.patientId ? await patientsService.brief(ctx, sale.patientId, db) : null;

    let billNumber: string | null = null;
    if (sale.billId) {
      billNumber = await billingService.billNumber(ctx, sale.billId, db);
    }

    // What each line has already had returned, so the return form can cap it.
    const returned = await repo.returnedBySaleLine(sale.id, db);
    const returnedFor = (key: string, quantity: number) => {
      const qty = Math.min(quantity, returned.get(key) ?? 0);
      returned.set(key, (returned.get(key) ?? 0) - qty);
      return qty;
    };

    return {
      id: sale.id,
      saleNumber: sale.saleNumber,
      patientId: sale.patientId,
      patientName: patient?.fullName ?? 'Walk-in customer',
      uhid: patient?.mrn ?? null,
      prescriptionId: sale.prescriptionId,
      billId: sale.billId,
      billNumber,
      status: sale.status,
      subtotalMinor: sale.subtotalMinor,
      taxMinor: sale.taxMinor,
      totalMinor: sale.totalMinor,
      note: sale.note,
      itemCount: sale.lines.length,
      createdAt: sale.createdAt.toISOString(),
      lines: sale.lines.map((l) => ({
        id: l.id,
        medicineId: l.medicineId,
        medicineName: l.medicine.name,
        batchId: l.batchId,
        batchNumber: l.batch.batchNumber,
        expiryDate: l.batch.expiryDate.toISOString().slice(0, 10),
        quantity: l.quantity,
        returnedQuantity: returnedFor(`${l.medicineId}:${l.batchId}`, l.quantity),
        unitPriceMinor: l.unitPriceMinor,
        taxPercent: l.taxPercent,
        taxMinor: l.taxMinor,
        totalMinor: l.totalMinor,
        substitutionReason: l.substitutionReason,
      })),
    };
  },

  async createSale(ctx: AuthedContext, input: CreateSaleBody) {
    const allergies = input.patientId ? await patientsService.allergies(ctx, input.patientId) : [];

    return prisma.$transaction(async (tx) => {
      const saleNumber = await settingsService.nextId(ctx, 'pharmacy_sale', tx);
      const saleId = randomUUID();
      const lines = await sellLines(
        ctx,
        input.items,
        { allergies, allergyOverrideReason: input.allergyOverrideReason, movementType: 'SALE', referenceId: saleId, referenceNumber: saleNumber, note: 'Counter sale' },
        tx,
      );
      const billId = input.patientId
        ? await billingService.createSaleBill(ctx, { patientId: input.patientId, note: `Pharmacy sale ${saleNumber}`, items: lines.billItems }, tx)
        : null;
      const sale = await repo.createSale(
        {
          ...scope(ctx),
          ...stamp(ctx),
          id: saleId,
          saleNumber,
          patientId: input.patientId,
          billId,
          status: 'COMPLETED',
          subtotalMinor: lines.subtotalMinor,
          taxMinor: lines.taxMinor,
          totalMinor: lines.totalMinor,
          note: input.note,
        },
        lines.saleLines,
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_sale',
          entityId: sale.id,
          patientId: input.patientId ?? undefined,
          summary: `Counter sale ${saleNumber} (₹${(lines.totalMinor / 100).toFixed(2)})${allergyNote(lines.allergyWarnings, input.allergyOverrideReason)}`,
        },
        tx,
      );
      return this.getSale(ctx, sale.id, tx);
    });
  },

  // ---- Returns --------------------------------------------------------------

  // A return is made against a sale: each line can give back at most what was sold less what was
  // already returned, the refund is that share of the line's total, and only unexpired stock goes
  // back on the shelf. The cashier pays the refund through billing.
  async createReturn(ctx: AuthedContext, input: CreateReturnBody) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return prisma.$transaction(async (tx) => {
      const sale = await repo.findSaleById(ctx.user.branchId, input.saleId, tx);
      if (!sale) throw notFound('Pharmacy sale');
      const returned = await repo.returnedBySaleLine(sale.id, tx);
      const returnNumber = await settingsService.nextId(ctx, 'pharmacy_return', tx);

      let totalMinor = 0;
      const returnLinesData = [];
      const restock = [];
      for (const item of input.items) {
        const key = `${item.medicineId}:${item.batchId}`;
        const line = sale.lines.find((l) => `${l.medicineId}:${l.batchId}` === key);
        if (!line) throw businessRule('NOT_ON_SALE', 'Only medicines on this sale can be returned against it.');
        const left = line.quantity - (returned.get(key) ?? 0);
        if (item.quantity > left) {
          throw businessRule('RETURN_OVER_SOLD', `Only ${left} of ${line.medicine.name} (batch ${line.batch.batchNumber}) can still be returned on this sale.`);
        }
        returned.set(key, (returned.get(key) ?? 0) + item.quantity);
        const refundMinor = Math.round((line.totalMinor * item.quantity) / line.quantity);
        totalMinor += refundMinor;
        returnLinesData.push({ ...scope(ctx), medicineId: line.medicineId, batchId: line.batchId, quantity: item.quantity, refundMinor });
        if (line.batch.expiryDate >= today) restock.push({ line, quantity: item.quantity });
      }

      const ret = await repo.createReturn(
        { ...scope(ctx), ...stamp(ctx), returnNumber, saleId: sale.id, patientId: sale.patientId, totalMinor, reason: input.reason },
        returnLinesData,
        tx,
      );

      for (const { line, quantity } of restock) {
        const balance = (await repo.changeStock(line.medicineId, line.batchId, quantity, tx))!;
        await repo.createMovement(
          {
            ...scope(ctx),
            medicineId: line.medicineId,
            batchId: line.batchId,
            type: 'RETURN',
            quantity,
            balanceAfter: balance,
            referenceId: ret.id,
            referenceNumber: returnNumber,
            note: `Returned: ${input.reason}`,
            createdBy: ctx.user.id,
          },
          tx,
        );
      }

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_return',
          entityId: ret.id,
          patientId: sale.patientId ?? undefined,
          summary: `Return ${returnNumber} on ${sale.saleNumber} (₹${(totalMinor / 100).toFixed(2)}${restock.length < input.items.length ? ', expired stock not put back' : ''}): ${input.reason}`,
        },
        tx,
      );

      return {
        id: ret.id,
        returnNumber: ret.returnNumber,
        saleId: ret.saleId,
        patientId: ret.patientId,
        totalMinor: ret.totalMinor,
        reason: ret.reason,
        createdAt: ret.createdAt.toISOString(),
        lines: ret.lines.map((l) => ({
          id: l.id,
          medicineId: l.medicineId,
          medicineName: l.medicine.name,
          batchId: l.batchId,
          batchNumber: l.batch.batchNumber,
          quantity: l.quantity,
          refundMinor: l.refundMinor,
        })),
      };
    });
  },
};
