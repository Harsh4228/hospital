import { prisma, type Db } from '../../database/client.ts';
import type { Prisma } from '../../database/generated/client.ts';
import type { ListAdmissionsQuery } from './ipd.schemas.ts';

export const ipdRepository = {
  // ---- Admissions -----------------------------------------------------------

  // Serialises admissions of one patient until the transaction ends, so two desks admitting the
  // same patient at once cannot both pass the "no open admission" check.
  async lockPatient(patientId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ipd:patient:${patientId}`}))`;
  },

  // Serialises dose records of one medication order (a double tap on "Given").
  async lockOrder(orderId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ipd:order:${orderId}`}))`;
  },

  // Takes the admission for a change only if it is still open and at the version the user loaded.
  // The row stays locked until the transaction ends. Returns false when someone got there first.
  async claimOpenAdmission(branchId: string, id: string, expectedVersion: number, data: Prisma.IpdAdmissionUncheckedUpdateManyInput, db: Db) {
    const result = await db.ipdAdmission.updateMany({
      where: { id, branchId, status: 'ADMITTED', version: expectedVersion },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  // Moves an open admission from one bed to another, only if it is still in the old bed.
  async moveBed(branchId: string, id: string, fromBedId: string, toBedId: string, updatedBy: string, db: Db) {
    const result = await db.ipdAdmission.updateMany({
      where: { id, branchId, status: 'ADMITTED', bedId: fromBedId },
      data: { bedId: toBedId, updatedBy, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  async findOpenAdmissionForPatient(branchId: string, patientId: string, db: Db = prisma) {
    return db.ipdAdmission.findFirst({
      where: { branchId, patientId, status: 'ADMITTED' },
    });
  },

  async createAdmission(data: Prisma.IpdAdmissionUncheckedCreateInput, db: Db = prisma) {
    return db.ipdAdmission.create({ data });
  },

  async findAdmissionById(branchId: string, id: string, db: Db = prisma) {
    return db.ipdAdmission.findFirst({
      where: { branchId, id },
      include: {
        dischargeSummary: true,
        _count: {
          select: {
            notes: true,
            medicationOrders: true,
          },
        },
      },
    });
  },

  // `patientIds`: patients whose name, MRN or phone matched the search (found by the patients module).
  async listAdmissions(branchId: string, query: ListAdmissionsQuery, patientIds: string[] | null = null, db: Db = prisma) {
    const where: Prisma.IpdAdmissionWhereInput = { branchId };

    if (query.status) {
      where.status = query.status;
    }
    if (query.patientId) {
      where.patientId = query.patientId;
    }
    if (query.doctorId) {
      where.admittingDoctorId = query.doctorId;
    }
    if (query.search) {
      where.OR = [
        { admissionNumber: { contains: query.search, mode: 'insensitive' } },
        { reason: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }

    const [total, data] = await Promise.all([
      db.ipdAdmission.count({ where }),
      db.ipdAdmission.findMany({
        where,
        orderBy: { admittedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    return { total, data };
  },

  async updateAdmission(
    id: string,
    data: Prisma.IpdAdmissionUncheckedUpdateInput,
    db: Db = prisma,
  ) {
    return db.ipdAdmission.update({
      where: { id },
      data: {
        ...data,
        version: { increment: 1 },
      },
    });
  },

  // ---- Clinical Notes -------------------------------------------------------

  async createNote(data: Prisma.IpdNoteUncheckedCreateInput, db: Db = prisma) {
    return db.ipdNote.create({ data });
  },

  async findNoteById(id: string, db: Db = prisma) {
    return db.ipdNote.findUnique({ where: { id } });
  },

  async listNotes(admissionId: string, db: Db = prisma) {
    return db.ipdNote.findMany({
      where: { admissionId },
      orderBy: { createdAt: 'asc' },
    });
  },

  // Notes are never edited: the only change is marking one entered in error, once.
  async markNoteInError(id: string, reason: string, updatedBy: string, db: Db = prisma) {
    const result = await db.ipdNote.updateMany({
      where: { id, isEnteredInError: false },
      data: { isEnteredInError: true, errorReason: reason, updatedBy, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  // ---- Medications (MAR) ----------------------------------------------------

  async createMedicationOrder(
    data: Prisma.IpdMedicationOrderUncheckedCreateInput,
    db: Db = prisma,
  ) {
    return db.ipdMedicationOrder.create({ data });
  },

  async findMedicationOrderById(id: string, db: Db = prisma) {
    return db.ipdMedicationOrder.findUnique({
      where: { id },
      include: { doses: { orderBy: { dueTime: 'asc' } } },
    });
  },

  async listMedicationOrders(admissionId: string, db: Db = prisma) {
    return db.ipdMedicationOrder.findMany({
      where: { admissionId },
      include: { doses: { orderBy: { dueTime: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
  },

  async updateMedicationOrder(
    id: string,
    data: Prisma.IpdMedicationOrderUncheckedUpdateInput,
    db: Db = prisma,
  ) {
    return db.ipdMedicationOrder.update({
      where: { id },
      data: {
        ...data,
        version: { increment: 1 },
      },
    });
  },

  async createMedicationDose(
    data: Prisma.IpdMedicationDoseUncheckedCreateInput,
    db: Db = prisma,
  ) {
    return db.ipdMedicationDose.create({ data });
  },

  async findMedicationDoseById(id: string, db: Db = prisma) {
    return db.ipdMedicationDose.findUnique({ where: { id } });
  },

  async findLiveDose(orderId: string, dueTime: Date, db: Db = prisma) {
    return db.ipdMedicationDose.findFirst({ where: { orderId, dueTime, isEnteredInError: false } });
  },

  // Doses are never edited: the only change is marking one entered in error, once.
  async markDoseInError(id: string, reason: string, updatedBy: string, db: Db = prisma) {
    const result = await db.ipdMedicationDose.updateMany({
      where: { id, isEnteredInError: false },
      data: { isEnteredInError: true, errorReason: reason, updatedBy, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  async stopMedicationOrder(id: string, data: { stoppedBy: string; stopReason: string; stoppedAt: Date }, db: Db = prisma) {
    const result = await db.ipdMedicationOrder.updateMany({
      where: { id, isStopped: false },
      data: { ...data, isStopped: true, updatedBy: data.stoppedBy, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  // ---- Discharge Summary ----------------------------------------------------

  async upsertDischargeSummary(
    data: Prisma.IpdDischargeSummaryUncheckedCreateInput,
    db: Db = prisma,
  ) {
    return db.ipdDischargeSummary.upsert({
      where: { admissionId: data.admissionId },
      create: data,
      update: {
        finalDiagnosis: data.finalDiagnosis,
        treatmentGiven: data.treatmentGiven,
        conditionAtDischarge: data.conditionAtDischarge,
        followUpAdvice: data.followUpAdvice,
        medicinesAdvice: data.medicinesAdvice,
        signedBy: data.signedBy,
        signedByName: data.signedByName,
        signedAt: data.signedAt ?? new Date(),
        updatedBy: data.updatedBy,
        version: { increment: 1 },
      },
    });
  },

  async findDischargeSummary(admissionId: string, db: Db = prisma) {
    return db.ipdDischargeSummary.findUnique({
      where: { admissionId },
    });
  },

  // ---- For reports (read-only) ----

  async countMovements(branchId: string, range: { start: Date; end: Date }) {
    const within = { gte: range.start, lt: range.end };
    const [admissions, discharges] = await Promise.all([
      prisma.ipdAdmission.count({ where: { branchId, admittedAt: within } }),
      prisma.ipdAdmission.count({ where: { branchId, dischargedAt: within } }),
    ]);
    return { admissions, discharges };
  },

  async billLinks(branchId: string, billIds: string[]) {
    return prisma.ipdAdmission.findMany({
      where: { branchId, billId: { in: billIds } },
      select: { billId: true, admittingDoctorId: true, departmentId: true },
    });
  },
};

