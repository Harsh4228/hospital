import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';
import type { MlcRegisterQuery } from './mlc.schemas.ts';

const withIntimations = { intimations: { orderBy: { intimatedAt: 'asc' } } } satisfies Prisma.EmergencyMlcInclude;
export type MlcRow = Prisma.EmergencyMlcGetPayload<{ include: typeof withIntimations }>;

export const mlcRepository = {
  async create(data: Prisma.EmergencyMlcUncheckedCreateInput, db: Db) {
    return db.emergencyMlc.create({ data, include: withIntimations });
  },

  async findByCase(branchId: string, caseId: string, db: Db = prisma) {
    return db.emergencyMlc.findFirst({ where: { branchId, caseId }, include: withIntimations });
  },

  // Which of these cases are MLC (not in error), for the board chip.
  async caseIdsWithMlc(branchId: string, caseIds: string[]) {
    if (caseIds.length === 0) return new Set<string>();
    const rows = await prisma.emergencyMlc.findMany({ where: { branchId, caseId: { in: caseIds }, enteredInError: false }, select: { caseId: true } });
    return new Set(rows.map((r) => r.caseId));
  },

  async update(id: string, data: Prisma.EmergencyMlcUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.emergencyMlc.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: withIntimations });
  },

  async addIntimation(data: Prisma.EmergencyPoliceIntimationUncheckedCreateInput, db: Db) {
    return db.emergencyPoliceIntimation.create({ data });
  },

  async findIntimation(branchId: string, mlcId: string, id: string, db: Db = prisma) {
    return db.emergencyPoliceIntimation.findFirst({ where: { branchId, mlcId, id } });
  },

  async updateIntimation(id: string, data: Prisma.EmergencyPoliceIntimationUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.emergencyPoliceIntimation.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async register(branchId: string, query: MlcRegisterQuery, range: { start?: Date; end?: Date }, patientIds: string[] | null) {
    const where: Prisma.EmergencyMlcWhereInput = {
      branchId,
      type: query.type,
      ...(query.includeErrors ? {} : { enteredInError: false }),
      ...(range.start || range.end ? { markedAt: { gte: range.start, lt: range.end } } : {}),
    };
    if (query.search) {
      where.OR = [
        { mlcNumber: { contains: query.search, mode: 'insensitive' } },
        { intimations: { some: { policeStation: { contains: query.search, mode: 'insensitive' } } } },
        { intimations: { some: { referenceNumber: { contains: query.search, mode: 'insensitive' } } } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const orderBy: Prisma.EmergencyMlcOrderByWithRelationInput[] = query.sort
      ? [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }]
      : [{ markedAt: 'desc' }, { id: 'desc' }];
    const [rows, total] = await prisma.$transaction([
      prisma.emergencyMlc.findMany({ where, orderBy, include: withIntimations, ...skipTake(query) }),
      prisma.emergencyMlc.count({ where }),
    ]);
    return { rows, total };
  },
};
