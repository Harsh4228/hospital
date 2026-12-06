import { auditService, diffChanges } from '../../audit/index.ts';
import { notFound } from '../../common/errors.ts';
import { logger } from '../../common/logger.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { EmrProblem } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { ipdService } from '../ipd/index.ts';
import { labService } from '../lab/index.ts';
import { opdService } from '../opd/index.ts';
import { patientsService } from '../patients/index.ts';
import { emrRepository as repo } from './emr.repository.ts';
import type { CreateProblemInput, ListProblemsQuery, UpdateProblemInput } from './emr.schemas.ts';

// How many of each the clinical summary shows.
export const SUMMARY_LIMIT = { opdVisits: 5, admissions: 5, labOrders: 3, vitals: 5 } as const;

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const dayDate = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null);
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

function toProblem(p: EmrProblem, names: Map<string, string>) {
  return {
    id: p.id,
    patientId: p.patientId,
    title: p.title,
    icd10Code: p.icd10Code,
    onsetDate: isoDay(p.onsetDate),
    status: p.status,
    resolvedDate: isoDay(p.resolvedDate),
    notes: p.notes,
    enteredInError: p.enteredInError,
    errorReason: p.errorReason,
    errorAt: p.errorAt,
    errorByName: p.errorBy ? (names.get(p.errorBy) ?? null) : null,
    recordedByName: p.createdBy ? (names.get(p.createdBy) ?? null) : null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    version: p.version,
  };
}

async function present(ctx: AuthedContext, rows: EmrProblem[]) {
  const names = await usersService.names(ctx, rows.flatMap((r) => [r.createdBy, r.errorBy].filter((id): id is string => Boolean(id))));
  return rows.map((r) => toProblem(r, names));
}

async function problemOrThrow(ctx: AuthedContext, patientId: string, id: string, db: Db = prisma) {
  const row = await repo.findProblem(ctx.user.hospitalId, patientId, id, db);
  if (!row) throw notFound('Problem');
  return row;
}

// One part of the summary from another module. If it fails, the summary still shows the rest
// and says this part is unavailable (null), rather than failing whole.
async function soft<T>(part: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    logger.warn({ part, err: error instanceof Error ? error.message : String(error) }, 'EMR summary part unavailable');
    return null;
  }
}

const AUDIT_FIELDS = ['title', 'icd10Code', 'onsetDate', 'status', 'resolvedDate', 'notes'] as const;

export const emrService = {
  // ---- Problem list ----------------------------------------------------------------------------

  async listProblems(ctx: AuthedContext, patientId: string, query: ListProblemsQuery) {
    const patient = await patientsService.brief(ctx, patientId);
    const { rows, total } = await repo.listProblems(ctx.user.hospitalId, patientId, query);
    await auditService.record(ctx, { action: 'read', entity: 'emr_problem', entityId: patientId, patientId, summary: `Viewed the problem list of ${patient.fullName} (${patient.mrn})` });
    return toPage(await present(ctx, rows), total, query);
  },

  async getProblem(ctx: AuthedContext, patientId: string, id: string) {
    const row = await problemOrThrow(ctx, patientId, id);
    await auditService.record(ctx, { action: 'read', entity: 'emr_problem', entityId: id, patientId, summary: `Viewed problem "${row.title}"` });
    return (await present(ctx, [row]))[0]!;
  },

  async addProblem(ctx: AuthedContext, patientId: string, input: CreateProblemInput) {
    const row = await prisma.$transaction(async (tx) => {
      const patient = await patientsService.brief(ctx, patientId, tx);
      const created = await repo.createProblem(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: patient.id,
          title: input.title,
          icd10Code: input.icd10Code ? input.icd10Code.toUpperCase() : null,
          onsetDate: dayDate(input.onsetDate),
          status: input.status,
          resolvedDate: input.status === 'RESOLVED' ? dayDate(input.resolvedDate) : null,
          notes: input.notes,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'emr_problem', entityId: created.id, patientId, summary: `Added problem "${created.title}" for ${patient.fullName} (${patient.mrn})` }, tx);
      return created;
    });
    return (await present(ctx, [row]))[0]!;
  },

  // Edit, or resolve / reopen (status and resolved date). Optimistic locking on the version.
  async updateProblem(ctx: AuthedContext, patientId: string, id: string, input: UpdateProblemInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await problemOrThrow(ctx, patientId, id, tx);
      assertVersion('problem', before, input.version);
      if (before.enteredInError) throw notFound('Problem');
      const after = await repo.updateProblem(
        id,
        {
          title: input.title,
          icd10Code: input.icd10Code ? input.icd10Code.toUpperCase() : null,
          onsetDate: dayDate(input.onsetDate),
          status: input.status,
          resolvedDate: input.status === 'RESOLVED' ? dayDate(input.resolvedDate) : null,
          notes: input.notes,
          updatedBy: ctx.user.id,
        },
        input.version,
        tx,
      );
      const resolving = before.status === 'ACTIVE' && after.status === 'RESOLVED';
      const reopening = before.status === 'RESOLVED' && after.status === 'ACTIVE';
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'emr_problem',
          entityId: id,
          patientId,
          summary: `${resolving ? 'Resolved' : reopening ? 'Reopened' : 'Updated'} problem "${after.title}"`,
          changes: diffChanges(before, after, AUDIT_FIELDS),
        },
        tx,
      );
      return after;
    });
    return (await present(ctx, [row]))[0]!;
  },

  // A wrong entry is never deleted: it is marked entered in error with the reason, and stays.
  async markEnteredInError(ctx: AuthedContext, patientId: string, id: string, version: number, reason: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await problemOrThrow(ctx, patientId, id, tx);
      assertVersion('problem', before, version);
      if (before.enteredInError) return before;
      const after = await repo.updateProblem(id, { enteredInError: true, errorReason: reason, errorAt: new Date(), errorBy: ctx.user.id, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'emr_problem', entityId: id, patientId, summary: `Marked problem "${before.title}" as entered in error: ${reason}`, changes: { enteredInError: { from: false, to: true } } },
        tx,
      );
      return after;
    });
    return (await present(ctx, [row]))[0]!;
  },

  // ---- Clinical summary ------------------------------------------------------------------------

  // The patient at a glance: allergies, active problems, recent OPD visits, admissions, verified
  // lab results and vitals. Other modules' parts are read through their services; a part that
  // cannot be loaded is null, so the rest still shows.
  async summary(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const [allergies, problems, opd, ipd, lab, vitals] = await Promise.all([
      soft('allergies', () => patientsService.allergies(ctx, patientId)),
      repo.activeProblems(ctx.user.hospitalId, patientId),
      soft('opd', () =>
        opdService.list(ctx, { page: 1, pageSize: SUMMARY_LIMIT.opdVisits, patientId, search: undefined, sort: undefined, date: undefined, doctorId: undefined, status: undefined, toBill: undefined }),
      ),
      soft('ipd', () => ipdService.listAdmissions(ctx, { page: 1, pageSize: SUMMARY_LIMIT.admissions, patientId })),
      soft('lab', async () => {
        const orders = await labService.listOrders(ctx, { page: 1, pageSize: SUMMARY_LIMIT.labOrders, patientId, status: 'VERIFIED', search: undefined });
        const details = await Promise.all(orders.data.map((o) => labService.getOrder(ctx, o.id)));
        return details.flatMap((o) =>
          o.items.flatMap((item) =>
            item.results.map((r) => ({
              orderId: o.id,
              orderNumber: o.orderNumber,
              verifiedAt: o.verifiedAt,
              testName: item.testName,
              parameterName: r.parameterName,
              value: r.value,
              unit: r.unit,
              referenceRange: r.referenceRange,
              flag: r.flag,
            })),
          ),
        );
      }),
      soft('vitals', () => patientsService.listVitals(ctx, patientId, { page: 1, pageSize: SUMMARY_LIMIT.vitals })),
    ]);
    await auditService.record(ctx, { action: 'read', entity: 'emr_summary', entityId: patientId, patientId, summary: `Viewed the clinical summary of ${patient.fullName} (${patient.mrn})` });
    return {
      patient: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName, gender: patient.gender, dateOfBirth: patient.dateOfBirth, deceasedAt: patient.deceasedAt },
      allergies,
      activeProblems: await present(ctx, problems),
      opdVisits: opd
        ? opd.data.map((v) => ({ id: v.id, visitNumber: v.visitNumber, status: v.status, doctorName: v.doctor.name, startedAt: v.startedAt, completedAt: v.completedAt }))
        : null,
      admissions: ipd
        ? ipd.data.map((a) => ({
            id: a.id,
            admissionNumber: a.admissionNumber,
            status: a.status,
            reason: a.reason,
            doctorName: a.admittingDoctorName,
            wardName: a.wardName,
            bedCode: a.bedCode,
            admittedAt: a.admittedAt,
            dischargedAt: a.dischargedAt,
          }))
        : null,
      labResults: lab,
      vitals: vitals
        ? vitals.data.map((v) => ({
            id: v.id,
            recordedAt: v.recordedAt,
            systolic: v.systolic,
            diastolic: v.diastolic,
            pulse: v.pulse,
            respiratoryRate: v.respiratoryRate,
            temperatureC: v.temperatureC,
            spo2: v.spo2,
            weightKg: v.weightKg,
          }))
        : null,
    };
  },
};
