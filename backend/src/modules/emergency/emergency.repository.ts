import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';
import type { ListEmergencyCasesQuery } from './emergency.schemas.ts';

const withNotes = { notes: { orderBy: { createdAt: 'asc' } } } satisfies Prisma.EmergencyCaseInclude;

export type EmergencyCaseRow = Prisma.EmergencyCaseGetPayload<{ include: typeof withNotes }>;

export const emergencyRepository = {
  async createCase(data: Prisma.EmergencyCaseUncheckedCreateInput, db: Db = prisma) {
    return db.emergencyCase.create({ data });
  },

  async findCaseById(branchId: string, id: string, db: Db = prisma) {
    return db.emergencyCase.findFirst({ where: { branchId, id }, include: withNotes });
  },

  async caseNumbers(branchId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await prisma.emergencyCase.findMany({ where: { branchId, id: { in: ids } }, select: { id: true, caseNumber: true } });
    return new Map(rows.map((r) => [r.id, r.caseNumber]));
  },

  async findOpenForPatient(branchId: string, patientId: string) {
    return prisma.emergencyCase.findFirst({ where: { branchId, patientId, status: { in: ['WAITING', 'IN_TREATMENT'] } }, orderBy: { arrivalTime: 'desc' } });
  },

  // The board: most urgent level first, then the longest wait (earliest arrival).
  async listCases(branchId: string, query: ListEmergencyCasesQuery, patientIds: string[] | null, db: Db = prisma) {
    const where: Prisma.EmergencyCaseWhereInput = { branchId };
    if (query.status === 'OPEN') where.status = { in: ['WAITING', 'IN_TREATMENT'] };
    else if (query.status !== 'ALL') where.status = query.status;
    if (query.triageLevel) where.triageLevel = query.triageLevel;
    if (query.search) {
      where.OR = [
        { caseNumber: { contains: query.search, mode: 'insensitive' } },
        { chiefComplaint: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const sort = query.sort;
    const orderBy: Prisma.EmergencyCaseOrderByWithRelationInput[] = sort
      ? [{ [sort.field]: sort.direction }, { arrivalTime: 'asc' }, { id: 'asc' }]
      : [{ triageLevel: 'asc' }, { arrivalTime: 'asc' }, { id: 'asc' }];

    const [total, data] = await Promise.all([
      db.emergencyCase.count({ where }),
      db.emergencyCase.findMany({ where, orderBy, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
    ]);
    return { total, data };
  },

  // Optimistic lock: the update matches only the version the client loaded.
  async updateCase(id: string, data: Prisma.EmergencyCaseUncheckedUpdateInput, expectedVersion: number, db: Db = prisma) {
    return db.emergencyCase.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async createNote(data: Prisma.EmergencyNoteUncheckedCreateInput, db: Db = prisma) {
    return db.emergencyNote.create({ data });
  },

  async findNote(caseId: string, noteId: string, db: Db = prisma) {
    return db.emergencyNote.findFirst({ where: { id: noteId, caseId } });
  },

  // The only change a note can take: marked entered in error.
  async markNoteError(
    id: string,
    data: { errorReason: string; errorMarkedBy: string; errorMarkedAt: Date },
    expectedVersion: number,
    db: Db = prisma,
  ) {
    return db.emergencyNote.update({
      where: { id, isEnteredInError: false, ...versionWhere(expectedVersion) },
      data: { ...data, isEnteredInError: true, updatedBy: data.errorMarkedBy, ...bumpVersion },
    });
  },
};
