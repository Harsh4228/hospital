import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListCasesQuery } from './mortuary.schemas.ts';

const caseInclude = { chamber: { select: { id: true, code: true } } } as const satisfies Prisma.MortuaryCaseInclude;
export type CaseRow = Prisma.MortuaryCaseGetPayload<{ include: typeof caseInclude }>;

export const mortuaryRepository = {
  // Serialises changes to one chamber, so two desks cannot fill it at once.
  async lockChamber(chamberId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`mortuary:chamber:${chamberId}`}))`;
  },

  // ---- Chambers --------------------------------------------------------------------------------

  async listChambers(branchId: string) {
    return prisma.mortuaryChamber.findMany({
      where: { branchId },
      orderBy: { code: 'asc' },
      include: { cases: { where: { status: 'IN_STORAGE' }, take: 1 } },
    });
  },

  async findChamber(branchId: string, id: string, db: Db = prisma) {
    return db.mortuaryChamber.findFirst({ where: { branchId, id } });
  },

  async findChamberByCode(branchId: string, code: string, db: Db = prisma) {
    return db.mortuaryChamber.findFirst({ where: { branchId, code } });
  },

  async createChamber(data: Prisma.MortuaryChamberUncheckedCreateInput, db: Db) {
    return db.mortuaryChamber.create({ data });
  },

  async updateChamber(id: string, data: Prisma.MortuaryChamberUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.mortuaryChamber.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Cases -----------------------------------------------------------------------------------

  async createCase(data: Prisma.MortuaryCaseUncheckedCreateInput, db: Db) {
    return db.mortuaryCase.create({ data, include: caseInclude });
  },

  async findCase(branchId: string, id: string, db: Db = prisma) {
    return db.mortuaryCase.findFirst({ where: { branchId, id }, include: caseInclude });
  },

  async findInStorageForPatient(branchId: string, patientId: string, db: Db = prisma) {
    return db.mortuaryCase.findFirst({ where: { branchId, patientId, status: 'IN_STORAGE' } });
  },

  async updateCase(id: string, data: Prisma.MortuaryCaseUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.mortuaryCase.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: caseInclude });
  },

  async listCases(branchId: string, query: ListCasesQuery, patientIds: string[] | null) {
    const where: Prisma.MortuaryCaseWhereInput = { branchId, status: query.status };
    if (query.search) {
      where.OR = [
        { caseNumber: { contains: query.search, mode: 'insensitive' } },
        { unknownDescription: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.mortuaryCase.findMany({
        where,
        include: caseInclude,
        orderBy: orderByFor<string, Prisma.MortuaryCaseOrderByWithRelationInput>(
          query.sort,
          { caseNumber: (d) => ({ caseNumber: d }), admittedAt: (d) => ({ admittedAt: d }), timeOfDeath: (d) => ({ timeOfDeath: d }) },
          [{ admittedAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.mortuaryCase.count({ where }),
    ]);
    return { rows, total };
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.mortuaryCase.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
