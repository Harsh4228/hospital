import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListDialysisQuery, ListPhysioPlansQuery, ListPregnanciesQuery } from './specialty.schemas.ts';

const pregnancyInclude = { visits: { orderBy: [{ visitDate: 'asc' }, { createdAt: 'asc' }] } } as const satisfies Prisma.SpecialtyPregnancyInclude;
const planInclude = { sessions: { orderBy: [{ sessionDate: 'asc' }, { createdAt: 'asc' }] } } as const satisfies Prisma.SpecialtyPhysioPlanInclude;

export type PregnancyWithVisits = Prisma.SpecialtyPregnancyGetPayload<{ include: typeof pregnancyInclude }>;
export type PlanWithSessions = Prisma.SpecialtyPhysioPlanGetPayload<{ include: typeof planInclude }>;

export interface ErrorMark {
  errorReason: string;
  errorBy: string;
  errorAt: Date;
}

const errorData = (data: ErrorMark) => ({ enteredInError: true, ...data, updatedBy: data.errorBy, ...bumpVersion });

// A search matches the patient's name or MRN (ids found through the patients module).
const patientFilter = (query: { patientId?: string }, patientIds: string[] | null) =>
  query.patientId ? { patientId: query.patientId } : patientIds ? { patientId: { in: patientIds } } : {};

export const specialtyRepository = {
  // Serialises pregnancy creation for one patient, so two desks cannot open two ongoing pregnancies.
  async lockPatient(patientId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`specialty:pregnancy:${patientId}`}))`;
  },

  // ---- ANC -------------------------------------------------------------------------------------

  async createPregnancy(data: Prisma.SpecialtyPregnancyUncheckedCreateInput, db: Db) {
    return db.specialtyPregnancy.create({ data, include: pregnancyInclude });
  },

  async findPregnancy(branchId: string, id: string, db: Db = prisma): Promise<PregnancyWithVisits | null> {
    return db.specialtyPregnancy.findFirst({ where: { branchId, id }, include: pregnancyInclude });
  },

  async findOngoingPregnancy(branchId: string, patientId: string, db: Db) {
    return db.specialtyPregnancy.findFirst({ where: { branchId, patientId, status: 'ONGOING', enteredInError: false } });
  },

  async updatePregnancy(id: string, data: Prisma.SpecialtyPregnancyUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.specialtyPregnancy.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: pregnancyInclude });
  },

  async markPregnancyError(id: string, data: ErrorMark, expectedVersion: number, db: Db) {
    return db.specialtyPregnancy.update({ where: { id, ...versionWhere(expectedVersion) }, data: errorData(data), include: pregnancyInclude });
  },

  async listPregnancies(branchId: string, query: ListPregnanciesQuery, patientIds: string[] | null) {
    const where: Prisma.SpecialtyPregnancyWhereInput = { branchId, status: query.status, ...patientFilter(query, patientIds) };
    const [rows, total] = await prisma.$transaction([
      prisma.specialtyPregnancy.findMany({
        where,
        include: pregnancyInclude,
        orderBy: orderByFor<string, Prisma.SpecialtyPregnancyOrderByWithRelationInput>(
          query.sort,
          { edd: (d) => ({ edd: d }), createdAt: (d) => ({ createdAt: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.specialtyPregnancy.count({ where }),
    ]);
    return { rows, total };
  },

  async createVisit(data: Prisma.SpecialtyAncVisitUncheckedCreateInput, db: Db) {
    return db.specialtyAncVisit.create({ data });
  },

  async findVisit(pregnancyId: string, id: string, db: Db) {
    return db.specialtyAncVisit.findFirst({ where: { pregnancyId, id } });
  },

  async markVisitError(id: string, data: ErrorMark, expectedVersion: number, db: Db) {
    return db.specialtyAncVisit.update({ where: { id, ...versionWhere(expectedVersion) }, data: errorData(data) });
  },

  // ---- Dialysis --------------------------------------------------------------------------------

  async createDialysis(data: Prisma.SpecialtyDialysisSessionUncheckedCreateInput, db: Db) {
    return db.specialtyDialysisSession.create({ data });
  },

  async findDialysis(branchId: string, id: string, db: Db = prisma) {
    return db.specialtyDialysisSession.findFirst({ where: { branchId, id } });
  },

  async markDialysisError(id: string, data: ErrorMark, expectedVersion: number, db: Db) {
    return db.specialtyDialysisSession.update({ where: { id, ...versionWhere(expectedVersion) }, data: errorData(data) });
  },

  async listDialysis(branchId: string, query: ListDialysisQuery, patientIds: string[] | null, range: { gte?: Date; lte?: Date }) {
    const where: Prisma.SpecialtyDialysisSessionWhereInput = { branchId, ...patientFilter(query, patientIds) };
    if (range.gte || range.lte) where.sessionDate = range;
    const [rows, total] = await prisma.$transaction([
      prisma.specialtyDialysisSession.findMany({
        where,
        orderBy: orderByFor<string, Prisma.SpecialtyDialysisSessionOrderByWithRelationInput>(
          query.sort,
          { sessionDate: (d) => ({ sessionDate: d }) },
          [{ sessionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.specialtyDialysisSession.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Physiotherapy ---------------------------------------------------------------------------

  async createPlan(data: Prisma.SpecialtyPhysioPlanUncheckedCreateInput, db: Db) {
    return db.specialtyPhysioPlan.create({ data, include: planInclude });
  },

  async findPlan(branchId: string, id: string, db: Db = prisma): Promise<PlanWithSessions | null> {
    return db.specialtyPhysioPlan.findFirst({ where: { branchId, id }, include: planInclude });
  },

  async updatePlan(id: string, data: Prisma.SpecialtyPhysioPlanUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.specialtyPhysioPlan.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: planInclude });
  },

  async markPlanError(id: string, data: ErrorMark, expectedVersion: number, db: Db) {
    return db.specialtyPhysioPlan.update({ where: { id, ...versionWhere(expectedVersion) }, data: errorData(data), include: planInclude });
  },

  async listPlans(branchId: string, query: ListPhysioPlansQuery, patientIds: string[] | null) {
    const where: Prisma.SpecialtyPhysioPlanWhereInput = { branchId, status: query.status, ...patientFilter(query, patientIds) };
    const [rows, total] = await prisma.$transaction([
      prisma.specialtyPhysioPlan.findMany({
        where,
        include: planInclude,
        orderBy: orderByFor<string, Prisma.SpecialtyPhysioPlanOrderByWithRelationInput>(
          query.sort,
          { startDate: (d) => ({ startDate: d }), createdAt: (d) => ({ createdAt: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.specialtyPhysioPlan.count({ where }),
    ]);
    return { rows, total };
  },

  async createSession(data: Prisma.SpecialtyPhysioSessionUncheckedCreateInput, db: Db) {
    return db.specialtyPhysioSession.create({ data });
  },

  async findSession(planId: string, id: string, db: Db) {
    return db.specialtyPhysioSession.findFirst({ where: { planId, id } });
  },

  async markSessionError(id: string, data: ErrorMark, expectedVersion: number, db: Db) {
    return db.specialtyPhysioSession.update({ where: { id, ...versionWhere(expectedVersion) }, data: errorData(data) });
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.specialtyPregnancy.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.specialtyAncVisit.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.specialtyDialysisSession.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.specialtyPhysioPlan.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.specialtyPhysioSession.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
