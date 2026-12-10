import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, Prisma, type Db } from '../../database/client.ts';
import type { ListBillsQuery, ListPaymentsQuery, PatientServicesQuery } from './billing.schemas.ts';

// Lines replaced on a draft are kept, marked deleted; everything else sees only the live ones.
const liveItems = { deletedAt: null } as const;
const itemCount = { _count: { select: { items: { where: liveItems } } } } as const;
const billWithItems = { items: { where: liveItems, orderBy: { position: 'asc' } }, ...itemCount } as const;
const paymentInclude = { bill: { select: { id: true, billNumber: true } } } as const;

import type { DateRange } from '../../common/date-range.ts';
export type { DateRange };
const between = ({ start, end }: DateRange) => (start || end ? { gte: start, lt: end } : undefined);

export const billingRepository = {
  // ---- Bills ----

  async listBills(branchId: string, query: ListBillsQuery, created: DateRange) {
    const where: Prisma.BillingBillWhereInput = {
      branchId,
      patientId: query.patientId,
      status: query.unpaid ? 'FINAL' : query.status,
      createdAt: between(created),
      ...(query.unpaid ? { paidMinor: { lt: prisma.billingBill.fields.totalMinor } } : {}),
      ...(query.payerKind ? { payerKind: query.payerKind } : {}),
      ...(query.search ? { billNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingBill.findMany({
        where,
        include: itemCount,
        orderBy: orderByFor<string, Prisma.BillingBillOrderByWithRelationInput>(
          query.sort,
          {
            createdAt: (d) => ({ createdAt: d }),
            billNumber: (d) => ({ billNumber: { sort: d, nulls: 'last' } }),
            totalMinor: (d) => ({ totalMinor: d }),
          },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.billingBill.count({ where }),
    ]);
    return { rows, total };
  },

  async findBill(branchId: string, id: string, db: Db = prisma) {
    return db.billingBill.findFirst({ where: { id, branchId }, include: billWithItems });
  },

  async createBill(data: Prisma.BillingBillUncheckedCreateInput, db: Db = prisma) {
    return db.billingBill.create({ data, include: billWithItems });
  },

  async updateBill(id: string, data: Prisma.BillingBillUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.billingBill.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: billWithItems });
  },

  async replaceItems(billId: string, items: Prisma.BillingBillItemCreateManyInput[], db: Db) {
    await db.billingBillItem.updateMany({ where: { billId, ...liveItems }, data: { deletedAt: new Date() } });
    await db.billingBillItem.createMany({ data: items });
  },

  // Adds to (or, with a negative amount, takes from) what was paid on a final bill, only while
  // the result stays between 0 and the total. Returns false when it would not, so two cashiers
  // cannot together take more than the bill. The version goes up too, so a cancel that loaded
  // the bill before this payment is refused.
  async changePaid(billId: string, amountMinor: number, db: Db) {
    const count = await db.$executeRaw`
      UPDATE billing.billing_bill SET paid_minor = paid_minor + ${amountMinor}, version = version + 1, updated_at = now()
      WHERE id = ${billId}::uuid AND status = 'FINAL'
        AND paid_minor + ${amountMinor} >= 0 AND paid_minor + ${amountMinor} <= total_minor - credited_minor`;
    return count === 1;
  },

  // ---- Payments ----

  // Serialises money movements for one patient (deposit balance checks) until the transaction ends.
  async lockPatientAccount(patientId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing:${patientId}`}))`;
  },

  async createPayment(data: Prisma.BillingPaymentUncheckedCreateInput, db: Db) {
    return db.billingPayment.create({ data, include: paymentInclude });
  },

  async listPayments(branchId: string, query: ListPaymentsQuery, received: DateRange) {
    const where: Prisma.BillingPaymentWhereInput = {
      branchId,
      patientId: query.patientId,
      billId: query.billId,
      kind: query.kind,
      mode: query.mode,
      receivedAt: between(received),
      ...(query.search ? { receiptNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingPayment.findMany({
        where,
        include: paymentInclude,
        orderBy: orderByFor<string, Prisma.BillingPaymentOrderByWithRelationInput>(
          query.sort,
          { receivedAt: (d) => ({ receivedAt: d }), amountMinor: (d) => ({ amountMinor: d }) },
          [{ receivedAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.billingPayment.count({ where }),
    ]);
    return { rows, total };
  },

  async findPayment(branchId: string, id: string, db: Db = prisma) {
    return db.billingPayment.findFirst({ where: { id, branchId }, include: paymentInclude });
  },

  async paymentsForBill(billId: string, db: Db = prisma) {
    return db.billingPayment.findMany({ where: { billId }, include: paymentInclude, orderBy: { receivedAt: 'asc' } });
  },

  // Deposits in, less what was used on bills (ADVANCE payments) and refunded from the deposit,
  // plus bill refunds put back into the deposit.
  async depositBalance(branchId: string, patientId: string, db: Db = prisma) {
    const [row] = await db.$queryRaw<{ balance: bigint | null }[]>`
      SELECT SUM(CASE
        WHEN kind = 'DEPOSIT' THEN amount_minor
        WHEN kind = 'PAYMENT' AND mode = 'ADVANCE' THEN -amount_minor
        WHEN kind = 'REFUND' AND bill_id IS NULL THEN -amount_minor
        WHEN kind = 'REFUND' AND bill_id IS NOT NULL AND mode = 'ADVANCE' THEN amount_minor
        ELSE 0 END) AS balance
      FROM billing.billing_payment
      WHERE branch_id = ${branchId}::uuid AND patient_id = ${patientId}::uuid`;
    return Number(row?.balance ?? 0);
  },

  // ---- Patient account ----

  async accountTotals(branchId: string, patientId: string) {
    const [final, drafts, unpaid, last] = await prisma.$transaction([
      prisma.billingBill.aggregate({ where: { branchId, patientId, status: 'FINAL' }, _sum: { totalMinor: true, paidMinor: true } }),
      prisma.billingBill.count({ where: { branchId, patientId, status: 'DRAFT' } }),
      prisma.billingBill.count({ where: { branchId, patientId, status: 'FINAL', paidMinor: { lt: prisma.billingBill.fields.totalMinor } } }),
      prisma.billingPayment.findFirst({ where: { branchId, patientId }, orderBy: { receivedAt: 'desc' }, select: { receivedAt: true } }),
    ]);
    return {
      billedMinor: final._sum.totalMinor ?? 0,
      paidMinor: final._sum.paidMinor ?? 0,
      draftBills: drafts,
      unpaidBills: unpaid,
      lastPaymentAt: last?.receivedAt ?? null,
    };
  },

  async servicesUsed(branchId: string, patientId: string, query: PatientServicesQuery) {
    const where: Prisma.BillingBillItemWhereInput = { branchId, ...liveItems, bill: { patientId, status: { not: 'CANCELLED' } } };
    const [rows, total] = await prisma.$transaction([
      prisma.billingBillItem.findMany({
        where,
        include: { bill: { select: { id: true, billNumber: true, status: true } } },
        orderBy: [{ createdAt: 'desc' }, { position: 'asc' }],
        ...skipTake(query),
      }),
      prisma.billingBillItem.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- What the patient sees through a shared link ----

  async finalBillsFor(branchId: string, patientId: string, take = 50) {
    return prisma.billingBill.findMany({
      where: { branchId, patientId, status: 'FINAL' },
      include: { items: { where: liveItems, orderBy: { position: 'asc' }, select: { name: true, quantity: true, totalMinor: true } } },
      orderBy: { finalisedAt: 'desc' },
      take,
    });
  },

  async paymentsFor(branchId: string, patientId: string, take = 50) {
    return prisma.billingPayment.findMany({ where: { branchId, patientId }, include: paymentInclude, orderBy: { receivedAt: 'desc' }, take });
  },

  // ---- Collections ----

  async collectionsByMode(branchId: string, range: Required<DateRange>) {
    return prisma.$queryRaw<{ mode: string; received: bigint | null; refunded: bigint | null; count: bigint }[]>`
      SELECT mode::text AS mode,
             SUM(amount_minor) FILTER (WHERE kind <> 'REFUND') AS received,
             SUM(amount_minor) FILTER (WHERE kind = 'REFUND') AS refunded,
             COUNT(*) AS count
      FROM billing.billing_payment
      WHERE branch_id = ${branchId}::uuid AND received_at >= ${range.start} AND received_at < ${range.end}
      GROUP BY mode`;
  },

  // ---- For reports (read-only aggregates) ----

  // Live lines of bills finalised in the range, summed per bill and service.
  async revenueLines(branchId: string, range: Required<DateRange>) {
    return prisma.$queryRaw<{ billId: string; serviceId: string | null; code: string; name: string; category: string; quantity: bigint; total: bigint }[]>`
      SELECT i.bill_id AS "billId", i.service_id AS "serviceId", i.code, i.name, i.category,
             SUM(i.quantity)::bigint AS quantity, SUM(i.total_minor)::bigint AS total
      FROM billing.billing_bill_item i
      JOIN billing.billing_bill b ON b.id = i.bill_id
      WHERE b.branch_id = ${branchId}::uuid AND b.status = 'FINAL' AND i.deleted_at IS NULL
        AND b.finalised_at >= ${range.start} AND b.finalised_at < ${range.end}
      GROUP BY i.bill_id, i.service_id, i.code, i.name, i.category`;
  },

  // Final bills with money still due (paid_minor is payments less refunds).
  async pendingDues(
    branchId: string,
    q: { skip: number; take: number; search?: string; sort?: { field: 'dueMinor' | 'finalisedAt' | 'billNumber'; direction: 'asc' | 'desc' } },
    finalised: DateRange,
  ) {
    const conditions = [Prisma.sql`branch_id = ${branchId}::uuid`, Prisma.sql`status = 'FINAL'`, Prisma.sql`paid_minor + credited_minor < total_minor`];
    if (q.search) conditions.push(Prisma.sql`bill_number ILIKE ${`%${q.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`);
    if (finalised.start) conditions.push(Prisma.sql`finalised_at >= ${finalised.start}`);
    if (finalised.end) conditions.push(Prisma.sql`finalised_at < ${finalised.end}`);
    const where = Prisma.join(conditions, ' AND ');
    const column = { dueMinor: Prisma.sql`(total_minor - credited_minor - paid_minor)`, finalisedAt: Prisma.sql`finalised_at`, billNumber: Prisma.sql`bill_number` }[q.sort?.field ?? 'dueMinor'];
    const direction = Prisma.raw((q.sort?.direction ?? 'desc') === 'desc' ? 'DESC' : 'ASC');
    const [rows, totals] = await Promise.all([
      prisma.$queryRaw<{ id: string; billNumber: string; patientId: string; finalisedAt: Date; totalMinor: number; paidMinor: number; creditedMinor: number }[]>`
        SELECT id, bill_number AS "billNumber", patient_id AS "patientId", finalised_at AS "finalisedAt",
               total_minor AS "totalMinor", paid_minor AS "paidMinor", credited_minor AS "creditedMinor"
        FROM billing.billing_bill WHERE ${where}
        ORDER BY ${column} ${direction}, id ASC
        LIMIT ${q.take} OFFSET ${q.skip}`,
      prisma.$queryRaw<{ count: bigint; due: bigint | null }[]>`
        SELECT COUNT(*)::bigint AS count, SUM(total_minor - credited_minor - paid_minor)::bigint AS due FROM billing.billing_bill WHERE ${where}`,
    ]);
    return { rows, total: Number(totals[0]?.count ?? 0), dueMinor: Number(totals[0]?.due ?? 0) };
  },
};
