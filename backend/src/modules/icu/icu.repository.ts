import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';

export const icuRepository = {
  async create(data: Prisma.IcuFlowsheetEntryUncheckedCreateInput, db: Db = prisma) {
    return db.icuFlowsheetEntry.create({ data });
  },

  async find(branchId: string, admissionId: string, id: string, db: Db = prisma) {
    return db.icuFlowsheetEntry.findFirst({ where: { branchId, admissionId, id } });
  },

  // Entries of one admission in [start, end), oldest first. Entered-in-error rows are kept and shown struck out.
  async listRange(branchId: string, admissionId: string, start: Date, end: Date, db: Db = prisma) {
    return db.icuFlowsheetEntry.findMany({
      where: { branchId, admissionId, recordedAt: { gte: start, lt: end } },
      orderBy: [{ recordedAt: 'asc' }, { createdAt: 'asc' }],
    });
  },

  // The latest valid entry per admission, for the ICU patient list.
  async latestFor(branchId: string, admissionIds: string[], db: Db = prisma) {
    if (admissionIds.length === 0) return [];
    return db.icuFlowsheetEntry.findMany({
      where: { branchId, admissionId: { in: admissionIds }, enteredInError: false },
      orderBy: [{ admissionId: 'asc' }, { recordedAt: 'desc' }],
      distinct: ['admissionId'],
    });
  },

  async markError(id: string, data: { errorReason: string; errorBy: string; errorAt: Date }, expectedVersion: number, db: Db) {
    return db.icuFlowsheetEntry.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { enteredInError: true, ...data, updatedBy: data.errorBy, ...bumpVersion },
    });
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.icuFlowsheetEntry.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
