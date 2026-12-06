import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { OPEN_STATUSES, type ListOrdersQuery } from './radiology.schemas.ts';

const orderInclude = {
  report: true,
  addenda: { where: { deletedAt: null }, orderBy: { addedAt: 'asc' as const } },
} as const;

export type RadiologyOrderRow = Prisma.RadiologyOrderGetPayload<{ include: typeof orderInclude }>;

export const radiologyRepository = {
  async create(data: Prisma.RadiologyOrderUncheckedCreateInput, db: Db) {
    return db.radiologyOrder.create({ data, include: orderInclude });
  },

  async find(branchId: string, id: string, db: Db = prisma) {
    return db.radiologyOrder.findFirst({ where: { branchId, id, deletedAt: null }, include: orderInclude });
  },

  // Service ids that already have an order from this OPD visit (the event may arrive twice).
  async serviceIdsForVisit(branchId: string, opdVisitId: string, db: Db) {
    const rows = await db.radiologyOrder.findMany({ where: { branchId, opdVisitId, deletedAt: null }, select: { serviceId: true } });
    return new Set(rows.map((r) => r.serviceId));
  },

  async update(id: string, data: Prisma.RadiologyOrderUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.radiologyOrder.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: orderInclude });
  },

  async createReport(data: Prisma.RadiologyReportUncheckedCreateInput, db: Db) {
    return db.radiologyReport.create({ data });
  },

  async updateReport(orderId: string, data: Prisma.RadiologyReportUncheckedUpdateInput, db: Db) {
    return db.radiologyReport.update({ where: { orderId }, data: { ...data, ...bumpVersion } });
  },

  async createAddendum(data: Prisma.RadiologyAddendumUncheckedCreateInput, db: Db) {
    return db.radiologyAddendum.create({ data });
  },

  async list(branchId: string, query: ListOrdersQuery, patientIds: string[] | null) {
    const createdAt: Prisma.DateTimeFilter | undefined =
      query.from || query.to
        ? { ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}), ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}) }
        : undefined;
    const where: Prisma.RadiologyOrderWhereInput = {
      branchId,
      deletedAt: null,
      patientId: query.patientId,
      modality: query.modality,
      source: query.source,
      status: query.status === 'OPEN' ? { in: [...OPEN_STATUSES] } : query.status,
      ...(createdAt ? { createdAt } : {}),
    };
    if (query.search) {
      where.OR = [
        { accessionNumber: { contains: query.search, mode: 'insensitive' } },
        { studyName: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const orderBy = orderByFor<string, Prisma.RadiologyOrderOrderByWithRelationInput>(
      query.sort,
      {
        createdAt: (d) => ({ createdAt: d }),
        scheduledAt: (d) => ({ scheduledAt: { sort: d, nulls: 'last' } }),
        accessionNumber: (d) => ({ accessionNumber: d }),
        priority: (d) => ({ priority: d }),
      },
      [{ createdAt: 'desc' }, { id: 'desc' }],
    );
    const [rows, total] = await prisma.$transaction([
      prisma.radiologyOrder.findMany({ where, orderBy, ...skipTake(query) }),
      prisma.radiologyOrder.count({ where }),
    ]);
    return { rows, total };
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.radiologyOrder.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
