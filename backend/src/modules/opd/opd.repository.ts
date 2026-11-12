import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { DateRange } from '../billing/billing.repository.ts';
import type { ListVisitsQuery } from './opd.schemas.ts';

// Lines replaced while a visit is in progress are kept, marked deleted.
const live = { deletedAt: null } as const;
const orderCount = { _count: { select: { orders: { where: live } } } } as const;
const details = {
  medicines: { where: live, orderBy: { position: 'asc' } },
  orders: { where: live, orderBy: { position: 'asc' } },
  ...orderCount,
} as const;

export const opdRepository = {
  // Serialises starting a visit for one appointment until the transaction ends.
  async lockAppointment(appointmentId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`opd:${appointmentId}`}))`;
  },

  async findByAppointment(branchId: string, appointmentId: string, db: Db) {
    return db.opdVisit.findFirst({ where: { branchId, appointmentId }, include: details });
  },

  async find(branchId: string, id: string, db: Db = prisma) {
    return db.opdVisit.findFirst({ where: { id, branchId }, include: details });
  },

  async create(data: Prisma.OpdVisitUncheckedCreateInput, db: Db) {
    return db.opdVisit.create({ data, include: details });
  },

  async update(id: string, data: Prisma.OpdVisitUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.opdVisit.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: details });
  },

  async replaceMedicines(visitId: string, rows: Prisma.OpdPrescriptionItemCreateManyInput[], db: Db) {
    await db.opdPrescriptionItem.updateMany({ where: { visitId, ...live }, data: { deletedAt: new Date() } });
    if (rows.length > 0) await db.opdPrescriptionItem.createMany({ data: rows });
  },

  async replaceOrders(visitId: string, rows: Prisma.OpdOrderCreateManyInput[], db: Db) {
    await db.opdOrder.updateMany({ where: { visitId, ...live }, data: { deletedAt: new Date() } });
    if (rows.length > 0) await db.opdOrder.createMany({ data: rows });
  },

  async list(branchId: string, query: ListVisitsQuery, started: DateRange) {
    const where: Prisma.OpdVisitWhereInput = {
      branchId,
      doctorId: query.doctorId,
      patientId: query.patientId,
      status: query.toBill ? 'COMPLETED' : query.status,
      ...(query.toBill ? { billId: null } : {}),
      ...(started.start ? { startedAt: { gte: started.start, lt: started.end } } : {}),
      ...(query.search ? { visitNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.opdVisit.findMany({
        where,
        include: orderCount,
        orderBy: orderByFor<string, Prisma.OpdVisitOrderByWithRelationInput>(
          query.sort,
          { startedAt: (d) => ({ startedAt: d }), visitNumber: (d) => ({ visitNumber: d }) },
          [{ startedAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.opdVisit.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- For reports (read-only) ----

  async countStarted(branchId: string, range: Required<DateRange>) {
    const started = { gte: range.start, lt: range.end };
    const [visits, completed] = await Promise.all([
      prisma.opdVisit.count({ where: { branchId, startedAt: started } }),
      prisma.opdVisit.count({ where: { branchId, startedAt: started, status: 'COMPLETED' } }),
    ]);
    return { visits, completed };
  },

  async findByBill(branchId: string, billId: string, db: Db) {
    return db.opdVisit.findFirst({ where: { branchId, billId }, select: { id: true, visitNumber: true, patientId: true } });
  },

  async doctorsForBills(branchId: string, billIds: string[]) {
    return prisma.opdVisit.findMany({ where: { branchId, billId: { in: billIds } }, select: { billId: true, doctorId: true } });
  },

  async listCompletedVisitsWithPrescriptions(
    branchId: string,
    query: { doctorId?: string; date?: string; search?: string; page: number; pageSize: number },
    db: Db = prisma,
  ) {
    const where: Prisma.OpdVisitWhereInput = {
      branchId,
      status: 'COMPLETED',
      medicines: { some: { deletedAt: null } },
      ...(query.doctorId ? { doctorId: query.doctorId } : {}),
      ...(query.date
        ? {
            completedAt: {
              gte: new Date(`${query.date}T00:00:00.000Z`),
              lte: new Date(`${query.date}T23:59:59.999Z`),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.opdVisit.findMany({
        where,
        orderBy: { completedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          medicines: { where: { deletedAt: null } },
        },
      }),
      db.opdVisit.count({ where }),
    ]);

    return { rows, total };
  },

  async findCompletedVisit(branchId: string, visitId: string, db: Db = prisma) {
    return db.opdVisit.findFirst({
      where: { branchId, id: visitId, status: 'COMPLETED' },
      include: {
        medicines: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
      },
    });
  },
};
