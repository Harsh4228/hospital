import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';
import type { NursingShift } from './nursing.schemas.ts';

export const nursingRepository = {
  // ---- Handover ----------------------------------------------------------------------------------

  // Serialises handovers of one admission, so two nurses cannot both write the same shift.
  async lockAdmission(admissionId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`nursing:${admissionId}`}))`;
  },

  async createHandover(data: Prisma.NursingHandoverUncheckedCreateInput, db: Db = prisma) {
    return db.nursingHandover.create({ data });
  },

  async findHandover(branchId: string, id: string, db: Db = prisma) {
    return db.nursingHandover.findFirst({ where: { branchId, id } });
  },

  async findHandoverForShift(admissionId: string, shiftDate: Date, shift: NursingShift, db: Db = prisma) {
    return db.nursingHandover.findFirst({ where: { admissionId, shiftDate, shift } });
  },

  async updateHandover(id: string, data: Prisma.NursingHandoverUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.nursingHandover.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Newest shift first.
  async listHandovers(branchId: string, admissionId: string, page: { page: number; pageSize: number }) {
    const where = { branchId, admissionId };
    const [rows, total] = await prisma.$transaction([
      prisma.nursingHandover.findMany({ where, orderBy: [{ shiftDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], ...skipTake(page) }),
      prisma.nursingHandover.count({ where }),
    ]);
    return { rows, total };
  },

  // The latest handover of each admission, for the ward list. Shifts of one day are ordered by
  // when they were written, which follows the shift order.
  async latestHandovers(branchId: string, admissionIds: string[], db: Db = prisma) {
    if (admissionIds.length === 0) return [];
    return db.nursingHandover.findMany({
      where: { branchId, admissionId: { in: admissionIds } },
      orderBy: [{ admissionId: 'asc' }, { shiftDate: 'desc' }, { createdAt: 'desc' }],
      distinct: ['admissionId'],
    });
  },

  // Handovers waiting for this user to acknowledge them, oldest first.
  async pendingFor(branchId: string, userId: string, db: Db = prisma) {
    return db.nursingHandover.findMany({
      where: { branchId, receivedById: userId, acknowledgedAt: null },
      orderBy: [{ createdAt: 'asc' }],
      take: 100,
    });
  },

  // ---- Intake / output ---------------------------------------------------------------------------

  async createIoEntry(data: Prisma.NursingIoEntryUncheckedCreateInput, db: Db = prisma) {
    return db.nursingIoEntry.create({ data });
  },

  async findIoEntry(branchId: string, admissionId: string, id: string, db: Db = prisma) {
    return db.nursingIoEntry.findFirst({ where: { branchId, admissionId, id } });
  },

  // Entries of one admission in [start, end), oldest first. Entered-in-error rows are kept.
  async listIoRange(branchId: string, admissionId: string, start: Date, end: Date, db: Db = prisma) {
    return db.nursingIoEntry.findMany({
      where: { branchId, admissionId, recordedAt: { gte: start, lt: end } },
      orderBy: [{ recordedAt: 'asc' }, { createdAt: 'asc' }],
    });
  },

  async markIoError(id: string, data: { errorReason: string; errorBy: string; errorAt: Date }, expectedVersion: number, db: Db) {
    return db.nursingIoEntry.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { enteredInError: true, ...data, updatedBy: data.errorBy, ...bumpVersion },
    });
  },

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.nursingHandover.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.nursingIoEntry.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
