import { randomUUID } from 'node:crypto';
import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { inventoryService } from '../inventory/index.ts';
import { ipdService } from '../ipd/index.ts';
import { opdService } from '../opd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { pharmacyRepository as repo } from './pharmacy.repository.ts';
import type {
  CancelIndentBody,
  CreateAdjustmentBody,
  CreateIndentBody,
  CreateMedicineBody,
  CreatePurchaseBody,
  CreateReturnBody,
  CreateSaleBody,
  DispenseIndentBody,
  DispensePrescriptionBody,
  IndentMedicinesQuery,
  ListBatchesQuery,
  ListIndentsQuery,
  ListMedicinesQuery,
  ListPurchasesQuery,
  ListSalesQuery,
  UpdateMedicineBody,
} from './pharmacy.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

// The hospital's date today (YYYY-MM-DD), and that date as a UTC midnight, the way expiry dates
// are stored: a batch whose expiry date is before it has expired. Never the server's own clock.
async function hospitalToday(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  const day = todayIn(timezone);
  return { timezone, day, date: new Date(`${day}T00:00:00.000Z`) };
}

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

const expiryState = (expiryDate: Date, today: Date) => ({
  isExpired: expiryDate < today,
  isNearExpiry: expiryDate >= today && expiryDate <= addDays(today, 30),
});

// What was already returned on each sale line. Newer return lines name their sale line; older ones
// only the medicine and batch, so they fill that medicine and batch's lines in order. Two lines
// of the same medicine and batch each keep their own limit.
export function returnedPerLine(
  lines: { id: string; medicineId: string; batchId: string; quantity: number }[],
  returns: { saleLineId: string | null; medicineId: string; batchId: string; quantity: number }[],
) {
  const out = new Map(lines.map((l) => [l.id, 0]));
  for (const r of returns) {
    if (r.saleLineId && out.has(r.saleLineId)) out.set(r.saleLineId, out.get(r.saleLineId)! + r.quantity);
  }
  for (const r of returns) {
    if (r.saleLineId && out.has(r.saleLineId)) continue;
    let left = r.quantity;
    for (const l of lines) {
      if (left === 0) break;
      if (l.medicineId !== r.medicineId || l.batchId !== r.batchId) continue;
      const take = Math.min(left, l.quantity - out.get(l.id)!);
      out.set(l.id, out.get(l.id)! + take);
      left -= take;
    }
  }
  return out;
}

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

type Indent = NonNullable<Awaited<ReturnType<typeof repo.findIndentById>>>;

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
  const { date: today } = await hospitalToday(ctx);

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
    const { timezone, day, date } = await hospitalToday(ctx);
    return repo.overviewStats(ctx.user.branchId, date, dayRangeIn(timezone, day));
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
    const { date: today } = await hospitalToday(ctx);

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
        ...expiryState(b.expiryDate, today),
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
    const { date: today } = await hospitalToday(ctx);
    const { rows, total } = await repo.listBatches(ctx.user.branchId, query, today);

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
      ...expiryState(b.expiryDate, today),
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
      staffService.names(ctx, doctorIds),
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
      staffService.names(ctx, [visit.doctorId]),
      patientsService.allergies(ctx, visit.patientId),
    ]);

    // Match each prescription item to medicines in stock
    const { date: today } = await hospitalToday(ctx);

    const items = await Promise.all(
      visit.medicines.map(async (item: { id: string; medicineId: string | null; medicine: string; dose: string; frequency: string; duration: string; instructions: string | null }) => {
        // The linked medicine, else the one whose code or name the doctor wrote.
        let medicine = item.medicineId ? await repo.findMedicineById(ctx.user.branchId, item.medicineId) : null;
        if (!medicine) {
          const match = await repo.findMedicineByCodeOrName(ctx.user.branchId, item.medicine);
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
            ...expiryState(b.expiryDate, today),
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
    const returned = returnedPerLine(sale.lines, await repo.returnLinesOfSale(sale.id, db));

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
        returnedQuantity: returned.get(l.id) ?? 0,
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

  // A return is made against a sale: each line can give back at most what was sold on it less what
  // was already returned on it, the refund is that share of the line's total, and only unexpired
  // stock goes back on the shelf. Returns on one sale run one after the other (the sale row is
  // locked first), so two at once cannot both pass the limit. The cashier pays the refund through
  // billing; a ward return on an indent is taken off the admission's running bill instead.
  async createReturn(ctx: AuthedContext, input: CreateReturnBody) {
    const { date: today } = await hospitalToday(ctx);

    return prisma.$transaction(async (tx) => {
      if (!(await repo.lockSale(ctx.user.branchId, input.saleId, tx))) throw notFound('Pharmacy sale');
      const sale = await repo.findSaleById(ctx.user.branchId, input.saleId, tx);
      if (!sale) throw notFound('Pharmacy sale');
      const returned = returnedPerLine(sale.lines, await repo.returnLinesOfSale(sale.id, tx));
      const returnNumber = await settingsService.nextId(ctx, 'pharmacy_return', tx);

      let totalMinor = 0;
      const returnLinesData = [];
      const restock = [];
      const credit = [];
      for (const item of input.items) {
        const lines = sale.lines.filter(
          (l) => l.medicineId === item.medicineId && l.batchId === item.batchId && (!item.saleLineId || l.id === item.saleLineId),
        );
        if (lines.length === 0) throw businessRule('NOT_ON_SALE', 'Only medicines on this sale can be returned against it.');
        const left = lines.reduce((sum, l) => sum + l.quantity - returned.get(l.id)!, 0);
        if (item.quantity > left) {
          throw businessRule('RETURN_OVER_SOLD', `Only ${left} of ${lines[0]!.medicine.name} (batch ${lines[0]!.batch.batchNumber}) can still be returned on this sale.`);
        }
        let quantity = item.quantity;
        for (const line of lines) {
          const take = Math.min(quantity, line.quantity - returned.get(line.id)!);
          if (take <= 0) continue;
          quantity -= take;
          returned.set(line.id, returned.get(line.id)! + take);
          const refundMinor = Math.round((line.totalMinor * take) / line.quantity);
          totalMinor += refundMinor;
          returnLinesData.push({ ...scope(ctx), saleLineId: line.id, medicineId: line.medicineId, batchId: line.batchId, quantity: take, refundMinor });
          credit.push({ code: line.medicine.code, unitPriceMinor: line.unitPriceMinor, quantity: take });
          if (line.batch.expiryDate >= today) restock.push({ line, quantity: take });
          if (quantity === 0) break;
        }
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

      // Medicines given to an admitted patient are not paid yet: while the running bill is a draft
      // they come off it. After the bill is final, the cashier refunds as for any sale.
      const indent = sale.billId ? await repo.findIndentBySaleId(sale.id, tx) : null;
      const credited = indent
        ? await billingService.changeRunningBill(ctx, sale.billId!, { summary: `Ward return ${returnNumber} on indent ${indent.indentNumber}`, credit }, tx)
        : false;

      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_return',
          entityId: ret.id,
          patientId: sale.patientId ?? undefined,
          summary: `Return ${returnNumber} on ${sale.saleNumber} (₹${(totalMinor / 100).toFixed(2)}${credited ? ', taken off the running bill' : ''}${restock.length < returnLinesData.length ? ', expired stock not put back' : ''}): ${input.reason}`,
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
        refundTo: credited ? ('RUNNING_BILL' as const) : ('CASHIER' as const),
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

  // ---- Ward indents ---------------------------------------------------------
  // A ward asks for an admitted patient's medicines; the pharmacist dispenses them first expiry
  // first, and the cost goes on the admission's running bill. Ward returns go through createReturn.

  // Active medicines a ward can ask for, with what is in stock (no prices or batches).
  async listIndentMedicines(ctx: AuthedContext, query: IndentMedicinesQuery) {
    const { rows, total } = await repo.listMedicines(ctx.user.branchId, { ...query, isActive: true, lowStock: undefined, category: undefined });
    const data = rows.map((m) => ({ id: m.id, code: m.code, name: m.name, genericName: m.genericName, form: m.form, strength: m.strength, unit: m.unit, quantityOnHand: m.quantityOnHand }));
    return toPage(data, total, query);
  },

  // The admission a ward is asking for, with the patient's allergies. Audited as a patient read.
  async indentAdmission(ctx: AuthedContext, admissionId: string) {
    const admission = await ipdService.admissionBrief(ctx, admissionId);
    const [patient, allergies] = await Promise.all([patientsService.brief(ctx, admission.patientId), patientsService.allergies(ctx, admission.patientId)]);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'ipd_admission',
      entityId: admission.id,
      patientId: admission.patientId,
      summary: `Opened admission ${admission.admissionNumber} to ask the pharmacy for medicines`,
    });
    return {
      admissionId: admission.id,
      admissionNumber: admission.admissionNumber,
      patientId: admission.patientId,
      patientName: patient.fullName,
      uhid: patient.mrn,
      wardName: admission.wardName,
      bedCode: admission.bedCode,
      status: admission.status,
      allergies,
    };
  },

  async listIndents(ctx: AuthedContext, query: ListIndentsQuery) {
    const { rows, total } = await repo.listIndents(ctx.user.branchId, query);
    const [patients, names] = await Promise.all([
      patientsService.briefs(ctx, rows.map((r) => r.patientId)),
      usersService.names(ctx, rows.map((r) => r.createdBy)),
    ]);
    const data = rows.map((r) => {
      const p = patients.get(r.patientId);
      return {
        id: r.id,
        indentNumber: r.indentNumber,
        status: r.status,
        admissionId: r.admissionId,
        admissionNumber: r.admissionNumber,
        patientId: r.patientId,
        patientName: p?.fullName ?? 'Unknown patient',
        uhid: p?.mrn ?? '',
        wardName: r.wardName,
        bedCode: r.bedCode,
        lineCount: r._count.lines,
        requestedByName: r.createdBy ? (names.get(r.createdBy) ?? null) : null,
        createdAt: r.createdAt.toISOString(),
        dispensedAt: r.dispensedAt?.toISOString() ?? null,
      };
    });
    return toPage(data, total, query);
  },

  async getIndent(ctx: AuthedContext, id: string) {
    const indent = await repo.findIndentById(ctx.user.branchId, id);
    if (!indent) throw notFound('Ward indent');
    const data = await this.indentDetail(ctx, indent);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'pharmacy_indent',
      entityId: indent.id,
      patientId: indent.patientId,
      summary: `Viewed ward indent ${indent.indentNumber}`,
    });
    return data;
  },

  async indentDetail(ctx: AuthedContext, indent: Indent, db: Db = prisma) {
    const { date: today } = await hospitalToday(ctx);
    const [patient, allergies, names, sale, available] = await Promise.all([
      patientsService.brief(ctx, indent.patientId, db),
      patientsService.allergies(ctx, indent.patientId),
      usersService.names(ctx, [indent.createdBy, indent.dispensedBy, indent.cancelledBy]),
      indent.saleId ? repo.findSaleById(ctx.user.branchId, indent.saleId, db) : Promise.resolve(null),
      Promise.all(indent.lines.map(async (l) => (await repo.findAvailableBatchesForMedicine(ctx.user.branchId, l.medicineId, today, db)).reduce((sum, b) => sum + b.quantity, 0))),
    ]);
    // Returned per medicine: each medicine is on an indent once, so its sale lines add up to it.
    const returnedByMedicine = new Map<string, number>();
    if (sale) {
      const perLine = returnedPerLine(sale.lines, await repo.returnLinesOfSale(sale.id, db));
      for (const l of sale.lines) returnedByMedicine.set(l.medicineId, (returnedByMedicine.get(l.medicineId) ?? 0) + (perLine.get(l.id) ?? 0));
    }
    const nameOf = (userId: string | null) => (userId ? (names.get(userId) ?? null) : null);
    return {
      id: indent.id,
      indentNumber: indent.indentNumber,
      status: indent.status,
      admissionId: indent.admissionId,
      admissionNumber: indent.admissionNumber,
      patientId: indent.patientId,
      patientName: patient.fullName,
      uhid: patient.mrn,
      wardName: indent.wardName,
      bedCode: indent.bedCode,
      lineCount: indent.lines.length,
      requestedByName: nameOf(indent.createdBy),
      createdAt: indent.createdAt.toISOString(),
      dispensedAt: indent.dispensedAt?.toISOString() ?? null,
      note: indent.note,
      allergies,
      dispensedByName: nameOf(indent.dispensedBy),
      cancelledAt: indent.cancelledAt?.toISOString() ?? null,
      cancelledByName: nameOf(indent.cancelledBy),
      cancelReason: indent.cancelReason,
      saleId: indent.saleId,
      saleNumber: sale?.saleNumber ?? null,
      totalMinor: sale?.totalMinor ?? null,
      version: indent.version,
      lines: indent.lines.map((l, idx) => ({
        id: l.id,
        medicineId: l.medicineId,
        medicineName: l.medicine.name,
        medicineCode: l.medicine.code,
        genericName: l.medicine.genericName,
        form: l.medicine.form,
        strength: l.medicine.strength,
        unit: l.medicine.unit,
        quantity: l.quantity,
        dispensedQuantity: l.dispensedQuantity,
        returnedQuantity: returnedByMedicine.get(l.medicineId) ?? 0,
        availableQuantity: available[idx] ?? 0,
        unitPriceMinor: l.medicine.priceMinor,
        taxPercent: l.medicine.taxPercent,
        note: l.note,
      })),
    };
  },

  async createIndent(ctx: AuthedContext, input: CreateIndentBody) {
    const admission = await ipdService.admissionBrief(ctx, input.admissionId);
    if (admission.status !== 'ADMITTED') {
      throw businessRule('ADMISSION_NOT_ACTIVE', 'This patient has been discharged. Medicines are asked for from the ward only during the stay.');
    }
    const ids = input.lines.map((l) => l.medicineId);
    const medicines = await repo.findMedicinesByIds(ctx.user.branchId, ids);
    if (medicines.length !== ids.length || medicines.some((m) => !m.isActive)) {
      throw businessRule('INVALID_MEDICINE', 'One of the medicines is inactive or not found.');
    }

    return prisma.$transaction(async (tx) => {
      const indentNumber = await settingsService.nextId(ctx, 'pharmacy_indent', tx);
      const indent = await repo.createIndent(
        {
          ...scope(ctx),
          ...stamp(ctx),
          indentNumber,
          admissionId: admission.id,
          admissionNumber: admission.admissionNumber,
          patientId: admission.patientId,
          wardName: admission.wardName,
          bedCode: admission.bedCode,
          note: input.note,
        },
        input.lines.map((l) => ({ ...scope(ctx), medicineId: l.medicineId, quantity: l.quantity, note: l.note })),
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'pharmacy_indent',
          entityId: indent.id,
          patientId: admission.patientId,
          summary: `Ward indent ${indentNumber} for admission ${admission.admissionNumber} (${input.lines.length} medicines) from ${admission.wardName}`,
        },
        tx,
      );
      return this.indentDetail(ctx, (await repo.findIndentById(ctx.user.branchId, indent.id, tx))!, tx);
    });
  },

  // Dispenses an indent once, in part when stock is short: each line takes from unexpired batches
  // first expiry first, a recorded drug allergy stops it until a reason is given, stock is taken
  // with conditional updates, and the medicines go on the admission's running bill, all in one
  // transaction. The indent is claimed first, so two pharmacists cannot both dispense it.
  async dispenseIndent(ctx: AuthedContext, id: string, input: DispenseIndentBody) {
    const indent = await repo.findIndentById(ctx.user.branchId, id);
    if (!indent) throw notFound('Ward indent');
    const notOpen = (status: string) =>
      businessRule('INDENT_NOT_OPEN', status === 'DISPENSED' ? `Indent ${indent.indentNumber} has already been dispensed.` : `Indent ${indent.indentNumber} was withdrawn by the ward.`);
    if (indent.status !== 'REQUESTED') throw notOpen(indent.status);
    assertVersion('ward indent', indent, input.version);

    const asked = new Map(indent.lines.map((l) => [l.id, l]));
    const perLine = new Map<string, number>();
    for (const item of input.items) {
      const line = asked.get(item.indentLineId);
      if (!line) throw businessRule('INVALID_INDENT_LINE', 'A dispensed line does not belong to this indent.');
      const total = (perLine.get(line.id) ?? 0) + item.quantity;
      if (total > line.quantity) throw businessRule('OVER_INDENT', `The ward asked for ${line.quantity} of ${line.medicine.name}. Give at most that.`);
      perLine.set(line.id, total);
    }

    const admission = await ipdService.admissionBrief(ctx, indent.admissionId);
    if (admission.status !== 'ADMITTED' || !admission.billId) {
      throw businessRule('ADMISSION_NOT_ACTIVE', 'This patient has been discharged. Withdraw the indent; medicines to take home are sold at the counter.');
    }
    const billId = admission.billId;
    const [{ date: today }, allergies] = await Promise.all([hospitalToday(ctx), patientsService.allergies(ctx, indent.patientId)]);

    return prisma.$transaction(async (tx) => {
      const saleId = randomUUID();
      const claimed = await repo.claimIndent(id, input.version, { status: 'DISPENSED', saleId, dispensedAt: new Date(), dispensedBy: ctx.user.id, updatedBy: ctx.user.id }, tx);
      if (!claimed) {
        const now = await repo.findIndentById(ctx.user.branchId, id, tx);
        if (now && now.status !== 'REQUESTED') throw notOpen(now.status);
        throw staleRecord('ward indent', now?.version);
      }

      const items: SaleItem[] = [];
      for (const [lineId, quantity] of perLine) {
        const line = asked.get(lineId)!;
        const batches = await repo.findAvailableBatchesForMedicine(ctx.user.branchId, line.medicineId, today, tx);
        const takes = allocateFirstExpiry(batches, quantity);
        if (!takes) {
          const inDate = batches.reduce((sum, b) => sum + b.quantity, 0);
          throw businessRule('INSUFFICIENT_STOCK', `Not enough ${line.medicine.name} in date: ${inDate} left, ${quantity} asked for. Give less, or receive more stock first.`);
        }
        items.push(...takes.map((t) => ({ medicineId: line.medicineId, batchId: t.batchId, quantity: t.quantity })));
      }

      const saleNumber = await settingsService.nextId(ctx, 'pharmacy_sale', tx);
      const lines = await sellLines(
        ctx,
        items,
        { allergies, allergyOverrideReason: input.allergyOverrideReason, movementType: 'DISPENSE', referenceId: saleId, referenceNumber: saleNumber, note: `Ward indent ${indent.indentNumber}` },
        tx,
      );
      const billed = await billingService.changeRunningBill(
        ctx,
        billId,
        {
          summary: `Added medicines from ward indent ${indent.indentNumber} (${saleNumber})`,
          add: lines.billItems.map((b) => ({
            code: b.code,
            name: b.name,
            quantity: b.quantity,
            unitPriceMinor: b.unitPriceMinor,
            tax: b.taxName ? { name: b.taxName, rateBasisPoints: b.taxRateBasisPoints } : null,
          })),
        },
        tx,
      );
      if (!billed) throw businessRule('BILL_NOT_DRAFT', 'The inpatient bill is already final, so nothing more can be added to it. Ask the billing desk.');

      await repo.createSale(
        {
          ...scope(ctx),
          ...stamp(ctx),
          id: saleId,
          saleNumber,
          patientId: indent.patientId,
          billId,
          status: 'COMPLETED',
          subtotalMinor: lines.subtotalMinor,
          taxMinor: lines.taxMinor,
          totalMinor: lines.totalMinor,
          note: `Ward indent ${indent.indentNumber}${input.note ? `: ${input.note}` : ''}`,
        },
        lines.saleLines,
        tx,
      );
      for (const [lineId, quantity] of perLine) await repo.setIndentLineDispensed(lineId, quantity, tx);

      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'pharmacy_indent',
          entityId: indent.id,
          patientId: indent.patientId,
          summary: `Dispensed ward indent ${indent.indentNumber} (${saleNumber}, ₹${(lines.totalMinor / 100).toFixed(2)} on the running bill)${allergyNote(lines.allergyWarnings, input.allergyOverrideReason)}`,
        },
        tx,
      );
      return this.indentDetail(ctx, (await repo.findIndentById(ctx.user.branchId, id, tx))!, tx);
    });
  },

  // The ward withdraws an indent the pharmacy has not dispensed yet.
  async cancelIndent(ctx: AuthedContext, id: string, input: CancelIndentBody) {
    const indent = await repo.findIndentById(ctx.user.branchId, id);
    if (!indent) throw notFound('Ward indent');
    if (indent.status !== 'REQUESTED') {
      throw businessRule(
        'INDENT_NOT_OPEN',
        indent.status === 'DISPENSED' ? `Indent ${indent.indentNumber} has already been dispensed. Return the medicines instead.` : `Indent ${indent.indentNumber} was already withdrawn.`,
      );
    }
    assertVersion('ward indent', indent, input.version);

    return prisma.$transaction(async (tx) => {
      const claimed = await repo.claimIndent(id, input.version, { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: ctx.user.id, cancelReason: input.reason, updatedBy: ctx.user.id }, tx);
      if (!claimed) throw staleRecord('ward indent');
      await auditService.record(
        ctx,
        { action: 'update', entity: 'pharmacy_indent', entityId: indent.id, patientId: indent.patientId, summary: `Withdrew ward indent ${indent.indentNumber}: ${input.reason}` },
        tx,
      );
      return this.indentDetail(ctx, (await repo.findIndentById(ctx.user.branchId, id, tx))!, tx);
    });
  },
};
