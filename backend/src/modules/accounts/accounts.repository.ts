import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListVouchersQuery } from './accounts.schemas.ts';

const voucherInclude = {
  lines: { orderBy: { position: 'asc' }, include: { ledger: { select: { code: true, name: true } } } },
} as const satisfies Prisma.AccountsVoucherInclude;

export type VoucherWithLines = Prisma.AccountsVoucherGetPayload<{ include: typeof voucherInclude }>;
export type LedgerWithGroup = Prisma.AccountsLedgerGetPayload<{ include: { group: true } }>;

const live = { deletedAt: null } as const;

export const accountsRepository = {
  // Serialises work on one key (the default chart of a branch, a day-end date).
  async lock(key: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`accounts:${key}`}))`;
  },

  // ---- Chart ----

  async countGroups(branchId: string, db: Db = prisma) {
    return db.accountsGroup.count({ where: { branchId } });
  },

  async createGroup(data: Prisma.AccountsGroupUncheckedCreateInput, db: Db) {
    return db.accountsGroup.create({ data });
  },

  async findGroup(branchId: string, id: string, db: Db = prisma) {
    return db.accountsGroup.findFirst({ where: { branchId, id } });
  },

  async findGroupByCode(branchId: string, code: string, db: Db = prisma) {
    return db.accountsGroup.findFirst({ where: { branchId, code } });
  },

  async chart(branchId: string, db: Db = prisma) {
    return db.accountsGroup.findMany({
      where: { branchId },
      include: { ledgers: { orderBy: { code: 'asc' }, include: { group: true } } },
      orderBy: [{ nature: 'asc' }, { code: 'asc' }],
    });
  },

  async createLedger(data: Prisma.AccountsLedgerUncheckedCreateInput, db: Db) {
    return db.accountsLedger.create({ data, include: { group: true } });
  },

  async findLedger(branchId: string, id: string, db: Db = prisma) {
    return db.accountsLedger.findFirst({ where: { branchId, id }, include: { group: true } });
  },

  async findLedgerByCode(branchId: string, code: string, db: Db = prisma) {
    return db.accountsLedger.findFirst({ where: { branchId, code } });
  },

  async ledgersByIds(branchId: string, ids: string[], db: Db = prisma) {
    return db.accountsLedger.findMany({ where: { branchId, id: { in: ids } }, include: { group: true } });
  },

  async systemLedgers(branchId: string, db: Db = prisma) {
    return db.accountsLedger.findMany({ where: { branchId, systemKey: { not: null } } });
  },

  async allLedgers(branchId: string, db: Db = prisma) {
    return db.accountsLedger.findMany({ where: { branchId }, include: { group: true }, orderBy: { code: 'asc' } });
  },

  async updateLedger(id: string, data: Prisma.AccountsLedgerUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.accountsLedger.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: { group: true } });
  },

  // ---- Vouchers ----

  async createVoucher(data: Prisma.AccountsVoucherUncheckedCreateInput, lines: Omit<Prisma.AccountsVoucherLineUncheckedCreateInput, 'voucherId'>[], db: Db) {
    const voucher = await db.accountsVoucher.create({ data });
    await db.accountsVoucherLine.createMany({ data: lines.map((l) => ({ ...l, voucherId: voucher.id })) });
    return db.accountsVoucher.findUniqueOrThrow({ where: { id: voucher.id }, include: voucherInclude });
  },

  async findVoucher(branchId: string, id: string, db: Db = prisma) {
    return db.accountsVoucher.findFirst({ where: { branchId, id, ...live }, include: voucherInclude });
  },

  async voucherNumbers(ids: string[], db: Db = prisma) {
    if (ids.length === 0) return [];
    return db.accountsVoucher.findMany({ where: { id: { in: ids } }, select: { id: true, voucherNumber: true } });
  },

  // Marks a posted voucher reversed; false when the version moved or it is no longer posted.
  async markReversed(id: string, expectedVersion: number, data: { reversedById: string; reversedAt: Date; reverseReason: string; updatedBy: string }, db: Db) {
    const { count } = await db.accountsVoucher.updateMany({ where: { id, version: expectedVersion, status: 'POSTED' }, data: { ...data, status: 'REVERSED', ...bumpVersion } });
    return count === 1;
  },

  // The unreversed day-end journal of a day, if any.
  async findDayEnd(branchId: string, day: Date, db: Db = prisma) {
    return db.accountsVoucher.findFirst({ where: { branchId, dayEndDate: day, source: 'DAY_END', status: 'POSTED', ...live }, include: voucherInclude });
  },

  async listVouchers(branchId: string, query: ListVouchersQuery, range: { from?: Date; to?: Date }) {
    const where: Prisma.AccountsVoucherWhereInput = { branchId, ...live, type: query.type };
    if (range.from || range.to) where.voucherDate = { gte: range.from, lte: range.to };
    if (query.search) {
      where.OR = [{ voucherNumber: { contains: query.search, mode: 'insensitive' } }, { narration: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.accountsVoucher.findMany({
        where,
        include: voucherInclude,
        orderBy: orderByFor<string, Prisma.AccountsVoucherOrderByWithRelationInput>(
          query.sort,
          { voucherDate: (d) => ({ voucherDate: d }), voucherNumber: (d) => ({ voucherNumber: d }), totalMinor: (d) => ({ totalMinor: d }) },
          [{ voucherDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.accountsVoucher.count({ where }),
    ]);
    return { rows, total };
  },

  async vouchersBetween(branchId: string, from: Date, to: Date) {
    return prisma.accountsVoucher.findMany({
      where: { branchId, ...live, voucherDate: { gte: from, lte: to } },
      include: voucherInclude,
      orderBy: [{ voucherDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  },

  // ---- Balances ----

  // Debits and credits of a ledger on vouchers dated before a day.
  async ledgerTotalsBefore(ledgerId: string, before: Date) {
    const r = await prisma.accountsVoucherLine.aggregate({
      where: { ledgerId, voucher: { ...live, voucherDate: { lt: before } } },
      _sum: { debitMinor: true, creditMinor: true },
    });
    return { debitMinor: r._sum.debitMinor ?? 0, creditMinor: r._sum.creditMinor ?? 0 };
  },

  async ledgerLines(ledgerId: string, from: Date, to: Date) {
    return prisma.accountsVoucherLine.findMany({
      where: { ledgerId, voucher: { ...live, voucherDate: { gte: from, lte: to } } },
      include: { voucher: { select: { id: true, voucherNumber: true, voucherDate: true, type: true, narration: true } } },
      orderBy: [{ voucher: { voucherDate: 'asc' } }, { voucher: { createdAt: 'asc' } }, { position: 'asc' }],
    });
  },

  // Debits and credits per ledger on vouchers dated up to and including a day.
  async totalsByLedger(branchId: string, upTo: Date) {
    return prisma.$queryRaw<{ ledgerId: string; debit: bigint | null; credit: bigint | null }[]>`
      SELECT l.ledger_id AS "ledgerId", SUM(l.debit_minor)::bigint AS debit, SUM(l.credit_minor)::bigint AS credit
      FROM accounts.accounts_voucher_line l
      JOIN accounts.accounts_voucher v ON v.id = l.voucher_id
      WHERE v.branch_id = ${branchId}::uuid AND v.deleted_at IS NULL AND v.voucher_date <= ${upTo}
      GROUP BY l.ledger_id`;
  },
};
