import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListPassesQuery } from './frontdesk.schemas.ts';

export const LIVE_PASS_STATUSES = ['ISSUED', 'CHECKED_IN'] as const;

export const frontdeskRepository = {
  // Serialises passes for one patient, so two desks cannot both issue the last allowed pass.
  async lockPatient(patientId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`frontdesk:${patientId}`}))`;
  },

  // Passes past their time are marked expired whenever someone looks.
  async expireOld(branchId: string, now: Date, db: Db = prisma) {
    await db.frontdeskVisitorPass.updateMany({
      where: { branchId, status: 'ISSUED', validUntil: { lt: now } },
      data: { status: 'EXPIRED', ...bumpVersion },
    });
  },

  async countLive(patientId: string, kind: 'VISITOR' | 'ATTENDANT', now: Date, db: Db) {
    return db.frontdeskVisitorPass.count({
      where: { patientId, kind, status: { in: [...LIVE_PASS_STATUSES] }, OR: [{ status: 'CHECKED_IN' }, { validUntil: { gte: now } }] },
    });
  },

  async create(data: Prisma.FrontdeskVisitorPassUncheckedCreateInput, db: Db) {
    return db.frontdeskVisitorPass.create({ data });
  },

  async find(branchId: string, id: string, db: Db = prisma) {
    return db.frontdeskVisitorPass.findFirst({ where: { branchId, id } });
  },

  async update(id: string, data: Prisma.FrontdeskVisitorPassUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.frontdeskVisitorPass.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async list(branchId: string, query: ListPassesQuery, patientIds: string[] | null) {
    const where: Prisma.FrontdeskVisitorPassWhereInput = {
      branchId,
      patientId: query.patientId,
      kind: query.kind,
      status: query.status === 'ACTIVE' ? { in: [...LIVE_PASS_STATUSES] } : query.status,
    };
    if (query.search) {
      where.OR = [
        { passNumber: { contains: query.search, mode: 'insensitive' } },
        { visitorName: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.frontdeskVisitorPass.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.frontdeskVisitorPass.count({ where }),
    ]);
    return { rows, total };
  },

  // Who is inside the building on a pass right now.
  async countInside(branchId: string) {
    return prisma.frontdeskVisitorPass.count({ where: { branchId, status: 'CHECKED_IN' } });
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.frontdeskVisitorPass.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
