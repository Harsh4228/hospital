import type { Prisma } from '../../database/generated/client.ts';
import { prisma, type Db } from '../../database/client.ts';
import { bumpVersion } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import type {
  ExpiryReportQuery,
  ListRegisterQuery,
  ListSupplierReturnsQuery,
  ListBatchesQuery,
  ListIndentsQuery,
  ListMedicinesQuery,
  ListPurchasesQuery,
  ListSalesQuery,
} from './pharmacy.schemas.ts';

export const pharmacyRepository = {
  // ---- For reports (read-only) ----------------------------------------------

  async salesTotals(branchId: string, range: { start: Date; end: Date }) {
    const [sales, returns] = await Promise.all([
      prisma.$queryRaw<{ count: bigint; total: bigint | null; tax: bigint | null }[]>`
        SELECT COUNT(*)::bigint AS count, SUM(total_minor)::bigint AS total, SUM(tax_minor)::bigint AS tax
        FROM pharmacy.pharmacy_sale
        WHERE branch_id = ${branchId}::uuid AND status = 'COMPLETED' AND created_at >= ${range.start} AND created_at < ${range.end}`,
      prisma.$queryRaw<{ total: bigint | null }[]>`
        SELECT SUM(total_minor)::bigint AS total
        FROM pharmacy.pharmacy_return
        WHERE branch_id = ${branchId}::uuid AND created_at >= ${range.start} AND created_at < ${range.end}`,
    ]);
    return { count: sales[0]?.count ?? 0n, total: sales[0]?.total ?? 0n, tax: sales[0]?.tax ?? 0n, returns: returns[0]?.total ?? 0n };
  },

  async salesByMedicine(branchId: string, range: { start: Date; end: Date }, limit: number) {
    return prisma.$queryRaw<{ medicineId: string; code: string; name: string; quantity: bigint; total: bigint }[]>`
      SELECT m.id AS "medicineId", m.code, m.name, SUM(l.quantity)::bigint AS quantity, SUM(l.total_minor)::bigint AS total
      FROM pharmacy.pharmacy_sale_line l
      JOIN pharmacy.pharmacy_sale s ON s.id = l.sale_id
      JOIN pharmacy.pharmacy_medicine m ON m.id = l.medicine_id
      WHERE s.branch_id = ${branchId}::uuid AND s.status = 'COMPLETED' AND s.created_at >= ${range.start} AND s.created_at < ${range.end}
      GROUP BY m.id, m.code, m.name
      ORDER BY total DESC, m.name ASC
      LIMIT ${limit}`;
  },

  // Stock on hand valued at cost and MRP; `today` is the hospital's date (YYYY-MM-DD).
  async stockValue(branchId: string, today: string) {
    const rows = await prisma.$queryRaw<{ batches: bigint; cost: bigint | null; mrp: bigint | null; expired: bigint | null }[]>`
      SELECT COUNT(*)::bigint AS batches,
             SUM(quantity::bigint * unit_cost_minor)::bigint AS cost,
             SUM(quantity::bigint * mrp_minor)::bigint AS mrp,
             SUM(quantity::bigint * unit_cost_minor) FILTER (WHERE expiry_date < ${today}::date)::bigint AS expired
      FROM pharmacy.pharmacy_batch
      WHERE branch_id = ${branchId}::uuid AND quantity > 0`;
    return rows[0] ?? { batches: 0n, cost: 0n, mrp: 0n, expired: 0n };
  },

  // ---- Medicine Master ------------------------------------------------------

  async listMedicines(branchId: string, query: ListMedicinesQuery, db: Db = prisma) {
    const where: Prisma.PharmacyMedicineWhereInput = {
      branchId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
              { genericName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    if (query.lowStock) {
      where.quantityOnHand = { lte: prisma.pharmacyMedicine.fields.reorderLevel };
    }

    const [rows, total] = await Promise.all([
      db.pharmacyMedicine.findMany({
        where,
        orderBy: [{ name: 'asc' }, { code: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          _count: { select: { batches: { where: { quantity: { gt: 0 } } } } },
        },
      }),
      db.pharmacyMedicine.count({ where }),
    ]);

    return { rows, total };
  },

  async findMedicineById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacyMedicine.findFirst({
      where: { branchId, id },
      include: {
        batches: {
          where: { quantity: { gt: 0 } },
          orderBy: { expiryDate: 'asc' },
        },
      },
    });
  },

  async findMedicineByCode(branchId: string, code: string, db: Db = prisma) {
    return db.pharmacyMedicine.findFirst({
      where: { branchId, code },
    });
  },

  // A prescription line names its medicine as the doctor wrote it: the code, or the name from
  // the medicine list (any case).
  async findMedicineByCodeOrName(branchId: string, text: string, db: Db = prisma) {
    const value = text.trim();
    if (!value) return null;
    return db.pharmacyMedicine.findFirst({
      where: { branchId, OR: [{ code: value }, { name: { equals: value, mode: 'insensitive' } }] },
      orderBy: { code: 'asc' },
    });
  },

  async findMedicinesByIds(branchId: string, ids: string[], db: Db = prisma) {
    return db.pharmacyMedicine.findMany({
      where: { branchId, id: { in: ids } },
    });
  },

  async createMedicine(data: Prisma.PharmacyMedicineUncheckedCreateInput, db: Db = prisma) {
    return db.pharmacyMedicine.create({ data });
  },

  async updateMedicine(
    id: string,
    data: Prisma.PharmacyMedicineUncheckedUpdateInput,
    expectedVersion: number,
    db: Db = prisma,
  ) {
    return db.pharmacyMedicine.update({
      where: { id, version: expectedVersion },
      data: { ...data, version: { increment: 1 } },
    });
  },

  // ---- Batches --------------------------------------------------------------

  // `today` is the hospital's date as a UTC midnight, the way expiry dates are stored.
  async listBatches(branchId: string, query: ListBatchesQuery, today: Date, db: Db = prisma) {
    const where: Prisma.PharmacyBatchWhereInput = {
      branchId,
      ...(query.medicineId ? { medicineId: query.medicineId } : {}),
      ...(query.inStock ? { quantity: { gt: 0 } } : {}),
      ...(query.search
        ? {
            OR: [
              { batchNumber: { contains: query.search, mode: 'insensitive' } },
              { medicine: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    if (query.expired) {
      where.expiryDate = { lt: today };
    } else if (query.expiringDays) {
      const future = new Date(today);
      future.setUTCDate(future.getUTCDate() + query.expiringDays);
      where.expiryDate = { gte: today, lte: future };
    }

    const [rows, total] = await Promise.all([
      db.pharmacyBatch.findMany({
        where,
        orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          medicine: { select: { id: true, name: true, code: true, unit: true } },
        },
      }),
      db.pharmacyBatch.count({ where }),
    ]);

    return { rows, total };
  },

  async findBatchById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacyBatch.findFirst({
      where: { branchId, id },
      include: {
        medicine: true,
      },
    });
  },

  // Unexpired batches in stock, first to expire first. `today` as for listBatches.
  async findAvailableBatchesForMedicine(branchId: string, medicineId: string, today: Date, db: Db = prisma) {
    return db.pharmacyBatch.findMany({
      where: {
        branchId,
        medicineId,
        quantity: { gt: 0 },
        expiryDate: { gte: today }, // Never issue expired
      },
      orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }],
    });
  },

  async createBatch(data: Prisma.PharmacyBatchUncheckedCreateInput, db: Db = prisma) {
    return db.pharmacyBatch.create({ data });
  },

  // Adds (or takes, when negative) stock on the batch and the medicine's total with conditional
  // updates, so two counters can never take the same units. Returns the medicine's new total, or
  // null when there is not enough: the caller throws and its transaction undoes any part done.
  async changeStock(medicineId: string, batchId: string | null, delta: number, db: Db = prisma) {
    const enough = delta < 0 ? { gte: -delta } : undefined;
    if (batchId) {
      const batch = await db.pharmacyBatch.updateMany({ where: { id: batchId, ...(enough && { quantity: enough }) }, data: { quantity: { increment: delta } } });
      if (batch.count === 0) return null;
    }
    const medicine = await db.pharmacyMedicine.updateMany({ where: { id: medicineId, ...(enough && { quantityOnHand: enough }) }, data: { quantityOnHand: { increment: delta } } });
    if (medicine.count === 0) return null;
    const row = await db.pharmacyMedicine.findUniqueOrThrow({ where: { id: medicineId }, select: { quantityOnHand: true } });
    return row.quantityOnHand;
  },

  // Every line already returned on a sale, for the return limit.
  async returnLinesOfSale(saleId: string, db: Db = prisma) {
    return db.pharmacyReturnLine.findMany({ where: { return: { saleId } }, select: { saleLineId: true, batchId: true, medicineId: true, quantity: true }, orderBy: { createdAt: 'asc' } });
  },

  // Holds the sale row until the transaction ends, so returns on one sale run one after the other.
  async lockSale(branchId: string, saleId: string, db: Db) {
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM pharmacy.pharmacy_sale WHERE id = ${saleId}::uuid AND branch_id = ${branchId}::uuid FOR UPDATE`;
    return rows.length === 1;
  },

  // ---- Purchases ------------------------------------------------------------

  async listPurchases(branchId: string, query: ListPurchasesQuery, db: Db = prisma) {
    const where: Prisma.PharmacyPurchaseWhereInput = {
      branchId,
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.search
        ? {
            OR: [
              { purchaseNumber: { contains: query.search, mode: 'insensitive' } },
              { supplierInvoiceNumber: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.pharmacyPurchase.findMany({
        where,
        orderBy: { receivedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          _count: { select: { lines: true } },
        },
      }),
      db.pharmacyPurchase.count({ where }),
    ]);

    return { rows, total };
  },

  async findPurchaseById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacyPurchase.findFirst({
      where: { branchId, id },
      include: {
        lines: {
          include: {
            medicine: { select: { id: true, name: true, code: true, unit: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  },

  async createPurchase(
    data: Prisma.PharmacyPurchaseUncheckedCreateInput,
    lines: Prisma.PharmacyPurchaseLineUncheckedCreateWithoutPurchaseInput[],
    db: Db = prisma,
  ) {
    return db.pharmacyPurchase.create({
      data: {
        ...data,
        lines: {
          create: lines,
        },
      },
      include: {
        lines: {
          include: {
            medicine: { select: { id: true, name: true, code: true, unit: true } },
          },
        },
      },
    });
  },

  // ---- Adjustments ----------------------------------------------------------

  async createAdjustment(data: Prisma.PharmacyAdjustmentUncheckedCreateInput, db: Db = prisma) {
    return db.pharmacyAdjustment.create({
      data,
      include: {
        medicine: { select: { id: true, name: true, code: true } },
      },
    });
  },

  // ---- Prescriptions & OPD visits --------------------------------------------

  async findCompletedSalesForPrescriptions(branchId: string, prescriptionIds: string[], db: Db = prisma) {
    if (prescriptionIds.length === 0) return [];
    return db.pharmacySale.findMany({
      where: { branchId, prescriptionId: { in: prescriptionIds }, status: 'COMPLETED' },
      select: { prescriptionId: true },
    });
  },

  // ---- Sales ----------------------------------------------------------------

  async listSales(branchId: string, query: ListSalesQuery, db: Db = prisma) {
    const where: Prisma.PharmacySaleWhereInput = {
      branchId,
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.from
        ? {
            createdAt: {
              gte: new Date(`${query.from}T00:00:00.000Z`),
              ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
            },
          }
        : query.to
          ? { createdAt: { lte: new Date(`${query.to}T23:59:59.999Z`) } }
          : {}),
      ...(query.search
        ? {
            OR: [
              { saleNumber: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.pharmacySale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          _count: { select: { lines: true } },
        },
      }),
      db.pharmacySale.count({ where }),
    ]);

    return { rows, total };
  },

  async findSaleById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacySale.findFirst({
      where: { branchId, id },
      include: {
        lines: {
          include: {
            medicine: { select: { id: true, name: true, code: true, unit: true, schedule: true } },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          },
        },
      },
    });
  },

  async createSale(
    data: Prisma.PharmacySaleUncheckedCreateInput,
    lines: Prisma.PharmacySaleLineUncheckedCreateWithoutSaleInput[],
    db: Db = prisma,
  ) {
    return db.pharmacySale.create({
      data: {
        ...data,
        lines: {
          create: lines,
        },
      },
      include: {
        lines: {
          include: {
            medicine: { select: { id: true, name: true, code: true, unit: true } },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          },
        },
      },
    });
  },

  // ---- Returns --------------------------------------------------------------

  async createReturn(
    data: Prisma.PharmacyReturnUncheckedCreateInput,
    lines: Prisma.PharmacyReturnLineUncheckedCreateWithoutReturnInput[],
    db: Db = prisma,
  ) {
    return db.pharmacyReturn.create({
      data: {
        ...data,
        lines: {
          create: lines,
        },
      },
      include: {
        lines: {
          include: {
            medicine: { select: { id: true, name: true, code: true } },
            batch: { select: { id: true, batchNumber: true } },
          },
        },
      },
    });
  },

  // ---- Ward indents ---------------------------------------------------------

  async listIndents(branchId: string, query: ListIndentsQuery, db: Db = prisma) {
    const where: Prisma.PharmacyIndentWhereInput = {
      branchId,
      status: query.status,
      admissionId: query.admissionId,
      ...(query.search
        ? {
            OR: [
              { indentNumber: { contains: query.search, mode: 'insensitive' } },
              { admissionNumber: { contains: query.search, mode: 'insensitive' } },
              { wardName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      db.pharmacyIndent.findMany({
        where,
        orderBy: orderByFor<string, Prisma.PharmacyIndentOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), indentNumber: (d) => ({ indentNumber: d }), wardName: (d) => ({ wardName: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
        include: { _count: { select: { lines: true } } },
      }),
      db.pharmacyIndent.count({ where }),
    ]);
    return { rows, total };
  },

  async findIndentById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacyIndent.findFirst({
      where: { branchId, id },
      include: { lines: { include: { medicine: true }, orderBy: { createdAt: 'asc' } } },
    });
  },

  async findIndentBySaleId(saleId: string, db: Db = prisma) {
    return db.pharmacyIndent.findUnique({ where: { saleId }, select: { id: true, indentNumber: true, admissionId: true } });
  },

  async createIndent(
    data: Prisma.PharmacyIndentUncheckedCreateInput,
    lines: Prisma.PharmacyIndentLineUncheckedCreateWithoutIndentInput[],
    db: Db = prisma,
  ) {
    return db.pharmacyIndent.create({ data: { ...data, lines: { create: lines } } });
  },

  // Moves a REQUESTED indent on, only if it is still at the version the user saw: two pharmacists
  // cannot both dispense it, and a withdrawn indent is never dispensed. False when it was not.
  async claimIndent(id: string, version: number, data: Prisma.PharmacyIndentUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.pharmacyIndent.updateMany({ where: { id, version, status: 'REQUESTED' }, data: { ...data, ...bumpVersion } });
    return count === 1;
  },

  async setIndentLineDispensed(lineId: string, dispensedQuantity: number, db: Db) {
    await db.pharmacyIndentLine.update({ where: { id: lineId }, data: { dispensedQuantity } });
  },

  // ---- Movements ------------------------------------------------------------

  async createMovement(data: Prisma.PharmacyMovementUncheckedCreateInput, db: Db = prisma) {
    return db.pharmacyMovement.create({ data });
  },

  // ---- Controlled-drug register (wave 4) ------------------------------------

  // A batch's quantity now, inside the caller's transaction: the register's running balance.
  async batchBalance(batchId: string, db: Db = prisma) {
    const row = await db.pharmacyBatch.findUniqueOrThrow({ where: { id: batchId }, select: { quantity: true } });
    return row.quantity;
  },

  async createRegisterEntry(data: Prisma.PharmacyControlledRegisterUncheckedCreateInput, db: Db = prisma) {
    return db.pharmacyControlledRegister.create({ data });
  },

  // Oldest first, as a register is read. `range` is the hospital's days as UTC instants.
  async listRegister(branchId: string, query: ListRegisterQuery, range: { start?: Date; end?: Date }, db: Db = prisma) {
    const where: Prisma.PharmacyControlledRegisterWhereInput = {
      branchId,
      medicineId: query.medicineId,
      ...(range.start || range.end ? { createdAt: { ...(range.start && { gte: range.start }), ...(range.end && { lt: range.end }) } } : {}),
    };
    const [rows, total] = await Promise.all([
      db.pharmacyControlledRegister.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...skipTake(query),
        include: {
          medicine: { select: { id: true, code: true, name: true, strength: true, form: true } },
          batch: { select: { id: true, batchNumber: true, expiryDate: true } },
        },
      }),
      db.pharmacyControlledRegister.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Returns to the supplier (wave 4) --------------------------------------

  async listSupplierReturns(branchId: string, query: ListSupplierReturnsQuery, db: Db = prisma) {
    const where: Prisma.PharmacySupplierReturnWhereInput = {
      branchId,
      deletedAt: null,
      status: query.status,
      supplierId: query.supplierId,
      ...(query.search ? { returnNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      db.pharmacySupplierReturn.findMany({
        where,
        orderBy: orderByFor<string, Prisma.PharmacySupplierReturnOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), returnNumber: (d) => ({ returnNumber: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
        include: { _count: { select: { lines: true } } },
      }),
      db.pharmacySupplierReturn.count({ where }),
    ]);
    return { rows, total };
  },

  async findSupplierReturnById(branchId: string, id: string, db: Db = prisma) {
    return db.pharmacySupplierReturn.findFirst({
      where: { branchId, id, deletedAt: null },
      include: {
        lines: {
          orderBy: { createdAt: 'asc' },
          include: {
            medicine: { select: { id: true, code: true, name: true, schedule: true, reorderLevel: true } },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          },
        },
      },
    });
  },

  async createSupplierReturn(
    data: Prisma.PharmacySupplierReturnUncheckedCreateInput,
    lines: Prisma.PharmacySupplierReturnLineUncheckedCreateWithoutReturnInput[],
    db: Db = prisma,
  ) {
    return db.pharmacySupplierReturn.create({ data: { ...data, lines: { create: lines } } });
  },

  // Moves a return on from `from`, only at the version the user saw. False when it was not.
  async claimSupplierReturn(id: string, version: number, from: 'DRAFT' | 'SENT', data: Prisma.PharmacySupplierReturnUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.pharmacySupplierReturn.updateMany({ where: { id, version, status: from, deletedAt: null }, data: { ...data, ...bumpVersion } });
    return count === 1;
  },

  // ---- Expiry report (wave 4) -------------------------------------------------

  // Batches in stock expiring on or before `until` (expired ones included), first to expire first.
  async expiringBatches(branchId: string, query: ExpiryReportQuery, until: Date, db: Db = prisma) {
    const where: Prisma.PharmacyBatchWhereInput = {
      branchId,
      quantity: { gt: 0 },
      expiryDate: { lte: until },
      ...(query.search
        ? { OR: [{ batchNumber: { contains: query.search, mode: 'insensitive' } }, { medicine: { name: { contains: query.search, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      db.pharmacyBatch.findMany({
        where,
        orderBy: [{ expiryDate: 'asc' }, { id: 'asc' }],
        ...skipTake(query),
        include: { medicine: { select: { id: true, code: true, name: true, schedule: true } } },
      }),
      db.pharmacyBatch.count({ where }),
    ]);
    return { rows, total };
  },

  // The whole report's value at cost, not only the page's (search ignored: the total is the shelf's).
  async expiringValue(branchId: string, until: string, today: string) {
    const rows = await prisma.$queryRaw<{ cost: bigint | null; expired: bigint | null }[]>`
      SELECT SUM(quantity::bigint * unit_cost_minor)::bigint AS cost,
             SUM(quantity::bigint * unit_cost_minor) FILTER (WHERE expiry_date < ${today}::date)::bigint AS expired
      FROM pharmacy.pharmacy_batch
      WHERE branch_id = ${branchId}::uuid AND quantity > 0 AND expiry_date <= ${until}::date`;
    return { cost: rows[0]?.cost ?? 0n, expired: rows[0]?.expired ?? 0n };
  },

  // ---- Generic substitutes (wave 4) -------------------------------------------

  // Other active medicines with the same generic name and strength (any case), with their
  // unexpired batches in stock.
  async findSubstitutes(branchId: string, medicine: { id: string; genericName: string; strength: string | null }, today: Date, db: Db = prisma) {
    return db.pharmacyMedicine.findMany({
      where: {
        branchId,
        isActive: true,
        id: { not: medicine.id },
        genericName: { equals: medicine.genericName, mode: 'insensitive' },
        strength: medicine.strength === null ? null : { equals: medicine.strength, mode: 'insensitive' },
        quantityOnHand: { gt: 0 },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 20,
      include: { batches: { where: { quantity: { gt: 0 }, expiryDate: { gte: today } }, orderBy: { expiryDate: 'asc' } } },
    });
  },

  // ---- Overview stats -------------------------------------------------------

  // `today` as for listBatches; `day` is the hospital's today as UTC instants, for today's sales.
  async overviewStats(branchId: string, today: Date, day: { start: Date; end: Date }, db: Db = prisma) {
    const in30Days = new Date(today);
    in30Days.setUTCDate(in30Days.getUTCDate() + 30);

    const [
      totalMedicines,
      batches,
      todaySales,
    ] = await Promise.all([
      db.pharmacyMedicine.count({ where: { branchId, isActive: true } }),
      db.pharmacyBatch.findMany({
        where: { branchId, quantity: { gt: 0 } },
        select: {
          quantity: true,
          unitCostMinor: true,
          expiryDate: true,
          medicineId: true,
        },
      }),
      db.pharmacySale.findMany({
        where: {
          branchId,
          status: 'COMPLETED',
          createdAt: { gte: day.start, lt: day.end },
        },
        select: { totalMinor: true },
      }),
    ]);

    // Compute metrics
    let nearExpiryCount = 0;
    let expiredCount = 0;
    let totalStockValueMinor = 0;
    for (const b of batches) {
      totalStockValueMinor += b.quantity * b.unitCostMinor;
      if (b.expiryDate < today) {
        expiredCount++;
      } else if (b.expiryDate <= in30Days) {
        nearExpiryCount++;
      }
    }

    const lowStockMedicines = await db.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint as count
      FROM pharmacy.pharmacy_medicine
      WHERE branch_id = ${branchId}::uuid
        AND is_active = true
        AND reorder_level > 0
        AND quantity_on_hand <= reorder_level
    `;
    const lowStockCount = Number(lowStockMedicines[0]?.count ?? 0);

    const todaySalesCount = todaySales.length;
    const todaySalesMinor = todaySales.reduce((acc, s) => acc + s.totalMinor, 0);

    return {
      totalMedicines,
      lowStockCount,
      nearExpiryCount,
      expiredCount,
      totalStockValueMinor,
      todaySalesCount,
      todaySalesMinor,
    };
  },
};
