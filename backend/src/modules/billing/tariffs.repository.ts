import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';

const rateCount = { _count: { select: { rates: true } } } as const;

export const tariffsRepository = {
  // ---- Tariffs ----

  async listTariffs(branchId: string, query: { page: number; pageSize: number; search?: string; active?: boolean }) {
    const where: Prisma.BillingTariffWhereInput = {
      branchId,
      isActive: query.active,
      ...(query.search ? { OR: [{ code: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingTariff.findMany({ where, include: rateCount, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], ...skipTake(query) }),
      prisma.billingTariff.count({ where }),
    ]);
    return { rows, total };
  },

  async findTariff(branchId: string, id: string, db: Db = prisma) {
    return db.billingTariff.findFirst({ where: { branchId, id }, include: rateCount });
  },

  async findTariffByCode(branchId: string, code: string, db: Db = prisma) {
    return db.billingTariff.findFirst({ where: { branchId, code } });
  },

  // The active tariff for a patient category, e.g. PMJAY. If several match, the newest wins.
  async tariffForCategory(branchId: string, category: string, corporateId: string | null, db: Db = prisma) {
    if (corporateId) {
      const forCompany = await db.billingTariff.findFirst({ where: { branchId, isActive: true, corporateId }, orderBy: { createdAt: 'desc' } });
      if (forCompany) return forCompany;
    }
    return db.billingTariff.findFirst({ where: { branchId, isActive: true, categories: { has: category } }, orderBy: { createdAt: 'desc' } });
  },

  async createTariff(data: Prisma.BillingTariffUncheckedCreateInput, db: Db) {
    return db.billingTariff.create({ data, include: rateCount });
  },

  async updateTariff(id: string, data: Prisma.BillingTariffUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.billingTariff.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: rateCount });
  },

  async rates(tariffId: string, db: Db = prisma) {
    return db.billingTariffRate.findMany({ where: { tariffId } });
  },

  async ratesFor(tariffId: string, serviceIds: string[], db: Db) {
    if (serviceIds.length === 0) return new Map<string, number>();
    const rows = await db.billingTariffRate.findMany({ where: { tariffId, serviceId: { in: serviceIds } } });
    return new Map(rows.map((r) => [r.serviceId, r.priceMinor]));
  },

  async replaceRates(tariffId: string, rates: Prisma.BillingTariffRateCreateManyInput[], db: Db) {
    await db.billingTariffRate.deleteMany({ where: { tariffId } });
    if (rates.length > 0) await db.billingTariffRate.createMany({ data: rates });
  },

  // ---- Corporate clients ----

  async listCorporates(branchId: string, query: { page: number; pageSize: number; search?: string; active?: boolean }) {
    const where: Prisma.BillingCorporateWhereInput = {
      branchId,
      isActive: query.active,
      ...(query.search ? { OR: [{ code: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingCorporate.findMany({ where, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], ...skipTake(query) }),
      prisma.billingCorporate.count({ where }),
    ]);
    return { rows, total };
  },

  async findCorporate(branchId: string, id: string, db: Db = prisma) {
    return db.billingCorporate.findFirst({ where: { branchId, id } });
  },

  // Matches the free-text company name on a patient's record to a client, ignoring case.
  async findCorporateByName(branchId: string, name: string, db: Db = prisma) {
    return db.billingCorporate.findFirst({ where: { branchId, isActive: true, name: { equals: name.trim(), mode: 'insensitive' } } });
  },

  async findCorporateByCode(branchId: string, code: string, db: Db = prisma) {
    return db.billingCorporate.findFirst({ where: { branchId, code } });
  },

  async createCorporate(data: Prisma.BillingCorporateUncheckedCreateInput, db: Db) {
    return db.billingCorporate.create({ data });
  },

  async updateCorporate(id: string, data: Prisma.BillingCorporateUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.billingCorporate.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async corporateNames(ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await prisma.billingCorporate.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  },

  // Patient money still owed to the hospital by the company, for its credit limit.
  async corporateOutstanding(corporateId: string, db: Db = prisma) {
    const [row] = await db.$queryRaw<{ due: bigint | null }[]>`
      SELECT SUM(payer_share_minor)::bigint AS due FROM billing.billing_bill
      WHERE corporate_id = ${corporateId}::uuid AND status = 'FINAL'`;
    return Number(row?.due ?? 0);
  },

  // ---- Credit notes ----

  async createCreditNote(data: Prisma.BillingCreditNoteUncheckedCreateInput, db: Db) {
    return db.billingCreditNote.create({ data });
  },

  // Adds a credit to a final bill only while it does not exceed what the patient still owes.
  async addCredit(billId: string, amountMinor: number, db: Db) {
    const count = await db.$executeRaw`
      UPDATE billing.billing_bill SET credited_minor = credited_minor + ${amountMinor}, version = version + 1, updated_at = now()
      WHERE id = ${billId}::uuid AND status = 'FINAL'
        AND credited_minor + ${amountMinor} <= total_minor - payer_share_minor - paid_minor`;
    return count === 1;
  },

  async listCreditNotes(branchId: string, query: { page: number; pageSize: number; billId?: string; patientId?: string; search?: string }) {
    const where: Prisma.BillingCreditNoteWhereInput = {
      branchId,
      billId: query.billId,
      patientId: query.patientId,
      ...(query.search ? { creditNoteNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingCreditNote.findMany({ where, include: { bill: { select: { id: true, billNumber: true } } }, orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.billingCreditNote.count({ where }),
    ]);
    return { rows, total };
  },
};
