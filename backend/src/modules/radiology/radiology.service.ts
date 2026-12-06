import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { env } from '../../config/env.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { RadiologyOrder } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { radiologyRepository as repo, type RadiologyOrderRow } from './radiology.repository.ts';
import type { AddendumInput, CancelInput, CreateOrderInput, ListOrdersQuery, Modality, PerformInput, ReportInput, ScheduleInput } from './radiology.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

type PatientRef = { id: string; mrn: string; fullName: string };
type Status = RadiologyOrder['status'];

// Radiology staff see a report while it is a draft; everyone else only once it is released.
const canSeeDraft = (ctx: AuthedContext) => ctx.user.permissions.has('radiology.reports.write') || ctx.user.permissions.has('radiology.reports.verify');

// Images exist once the study is performed; before that there is nothing to open.
const HAS_IMAGES: readonly Status[] = ['PERFORMED', 'REPORTED', 'VERIFIED'];

// PACS viewer link: PACS_VIEWER_URL with {accession} replaced, or ?accession= appended.
// Null when no PACS is configured.
export function viewerUrlFor(accessionNumber: string, base: string | null | undefined = env.PACS_VIEWER_URL) {
  if (!base) return null;
  const value = encodeURIComponent(accessionNumber);
  if (base.includes('{accession}')) return base.replaceAll('{accession}', value);
  return `${base}${base.includes('?') ? '&' : '?'}accession=${value}`;
}

// The modality of an IMAGING service, from its code or name (XR-CHEST, "CT brain", "Ultrasound...").
export function guessModality(code: string, name: string): Modality {
  const text = `${code} ${name}`.toUpperCase();
  if (/\bMRI\b|\bMR\b|MAGNETIC/.test(text)) return 'MRI';
  if (/\bCT\b|\bCECT\b|\bNCCT\b|\bHRCT\b|COMPUTED TOMO/.test(text)) return 'CT';
  if (/\bUSG\b|ULTRASOUND|ULTRASONO|DOPPLER|SONO/.test(text)) return 'USG';
  if (/\bXR\b|^XR-|X-RAY|XRAY|RADIOGRAPH/.test(text)) return 'XRAY';
  return 'OTHER';
}

function present(ctx: AuthedContext, row: RadiologyOrderRow, patient: PatientRef | undefined, names: { staff: Map<string, string>; users: Map<string, string> }) {
  const user = (id: string | null) => (id ? { id, name: names.users.get(id) ?? 'Staff' } : null);
  const showReport = row.report && (row.report.status === 'FINAL' || canSeeDraft(ctx));
  return {
    ...summary(row, patient, names.staff),
    opdVisitId: row.opdVisitId,
    admissionId: row.admissionId,
    serviceId: row.serviceId,
    clinicalNotes: row.clinicalNotes,
    orderingDoctorId: row.orderingDoctorId,
    performedBy: user(row.performedBy),
    technicianNote: row.technicianNote,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    billId: row.billId,
    report:
      showReport && row.report
        ? {
            status: row.report.status,
            findings: row.report.findings,
            impression: row.report.impression,
            reportedBy: user(row.report.reportedBy),
            reportedAt: row.report.reportedAt.toISOString(),
            verifiedBy: user(row.report.verifiedBy),
            verifiedAt: row.report.verifiedAt?.toISOString() ?? null,
          }
        : null,
    addenda: row.addenda.map((a) => ({ id: a.id, text: a.text, reason: a.reason, addedBy: user(a.addedBy), addedAt: a.addedAt.toISOString() })),
  };
}

function summary(row: RadiologyOrder, patient: PatientRef | undefined, staff: Map<string, string>) {
  return {
    id: row.id,
    accessionNumber: row.accessionNumber,
    patient: patient ? { id: patient.id, mrn: patient.mrn, fullName: patient.fullName } : { id: row.patientId, mrn: '', fullName: 'Unknown patient' },
    source: row.source,
    studyName: row.studyName,
    modality: row.modality,
    bodyPart: row.bodyPart,
    priority: row.priority,
    orderingDoctorName: row.orderingDoctorId ? (staff.get(row.orderingDoctorId) ?? null) : null,
    status: row.status,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    scheduledRoom: row.scheduledRoom,
    performedAt: row.performedAt?.toISOString() ?? null,
    viewerUrl: HAS_IMAGES.includes(row.status) ? viewerUrlFor(row.accessionNumber) : null,
    createdAt: row.createdAt.toISOString(),
    version: row.version,
  };
}

async function orderOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.find(ctx.user.branchId, id, db);
  if (!row) throw notFound('Imaging order');
  return row;
}

async function forUpdate(ctx: AuthedContext, id: string, expected: number, tx: Db) {
  const row = await orderOrThrow(ctx, id, tx);
  assertVersion('imaging order', row, expected);
  return row;
}

function requireStatus(row: RadiologyOrder, allowed: readonly Status[], message: string) {
  if (!allowed.includes(row.status)) throw businessRule('INVALID_STATUS_CHANGE', message);
}

// An active IMAGING service from the price master, or a 422.
async function imagingService(ctx: AuthedContext, serviceId: string, db: Db = prisma) {
  const service = (await settingsService.pricedServices(ctx, [serviceId], db)).get(serviceId);
  if (!service) throw notFound('Imaging service');
  if (service.category !== 'IMAGING') throw businessRule('NOT_IMAGING', `${service.name} is not an imaging service. Pick one from the IMAGING services in the price master.`);
  if (!service.isActive) throw businessRule('SERVICE_INACTIVE', `${service.name} is no longer offered.`);
  return service;
}

export const radiologyService = {
  async listOrders(ctx: AuthedContext, query: ListOrdersQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.list(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    const [patients, staff] = await Promise.all([
      patientsService.briefs(ctx, rows.map((r) => r.patientId)),
      staffService.names(ctx, rows.map((r) => r.orderingDoctorId).filter((v): v is string => Boolean(v))),
    ]);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'radiology_order', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed imaging orders of a patient' });
    }
    return toPage(rows.map((r) => summary(r, patients.get(r.patientId), staff)), total, query);
  },

  async getOrder(ctx: AuthedContext, id: string) {
    const row = await orderOrThrow(ctx, id);
    const order = await radiologyService.detail(ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'radiology_order', entityId: id, patientId: row.patientId, summary: `Viewed imaging order ${row.accessionNumber}` });
    return order;
  },

  async detail(ctx: AuthedContext, row: RadiologyOrderRow) {
    const userIds = [row.performedBy, row.report?.reportedBy ?? null, row.report?.verifiedBy ?? null, ...row.addenda.map((a) => a.addedBy)];
    const [patients, staff, users] = await Promise.all([
      patientsService.briefs(ctx, [row.patientId]),
      staffService.names(ctx, row.orderingDoctorId ? [row.orderingDoctorId] : []),
      usersService.names(ctx, userIds),
    ]);
    return present(ctx, row, patients.get(row.patientId), { staff, users });
  },

  // Walk-in and inpatient orders. A walk-in order opens a draft bill for the study, like a walk-in
  // lab order. An inpatient study is not billed here yet (the stay's running bill takes it by
  // hand until IPD exposes its bill id; see wave3-snippets/radiology.md). OPD orders
  // come from the finished visit (events/opd-visit-completed.ts), already on the visit's bill.
  async createOrder(ctx: AuthedContext, input: CreateOrderInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    if (patient.deceasedAt) throw businessRule('PATIENT_DECEASED', 'This patient has died. Imaging cannot be ordered.');
    const service = await imagingService(ctx, input.serviceId);

    const row = await prisma.$transaction(async (tx) => {
      const admissionId = input.source === 'IPD' ? await ipdService.openAdmissionId(ctx, patient.id, tx) : null;
      if (input.source === 'IPD' && !admissionId) throw businessRule('NOT_ADMITTED', `${patient.fullName} is not admitted. Order it as a walk-in study.`);
      const accessionNumber = await settingsService.nextId(ctx, 'radiology_accession', tx);
      const billId =
        input.source === 'WALK_IN'
          ? await billingService.createVisitBill(ctx, { patientId: patient.id, note: `Imaging ${accessionNumber}`, fee: null, serviceIds: [service.id] }, tx)
          : null;
      const created = await repo.create(
        {
          ...scope(ctx),
          ...stamp(ctx),
          accessionNumber,
          patientId: patient.id,
          source: input.source,
          admissionId,
          serviceId: service.id,
          studyName: service.name,
          modality: input.modality ?? guessModality(service.code, service.name),
          bodyPart: input.bodyPart,
          priority: input.priority,
          clinicalNotes: input.clinicalNotes,
          orderingDoctorId: input.orderingDoctorId,
          status: 'ORDERED',
          billId,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'radiology_order', entityId: created.id, patientId: patient.id, summary: `Ordered ${service.name} (${accessionNumber}) for ${patient.fullName} (${patient.mrn})` },
        tx,
      );
      return created;
    });
    return radiologyService.detail(ctx, row);
  },

  // Book (or move) the slot on the machine.
  async schedule(ctx: AuthedContext, id: string, input: ScheduleInput) {
    return radiologyService.change(ctx, id, input.version, (before) => {
      requireStatus(before, ['ORDERED', 'SCHEDULED'], 'Only a study not yet performed can be scheduled.');
      return {
        data: { status: 'SCHEDULED', scheduledAt: new Date(input.scheduledAt), scheduledRoom: input.room },
        summary: `${before.status === 'SCHEDULED' ? 'Rescheduled' : 'Scheduled'} ${before.studyName} (${before.accessionNumber})`,
        changes: { status: { from: before.status, to: 'SCHEDULED' }, scheduledAt: { from: before.scheduledAt?.toISOString() ?? null, to: input.scheduledAt } },
      };
    });
  },

  // The technician has taken the images.
  async perform(ctx: AuthedContext, id: string, input: PerformInput) {
    return radiologyService.change(ctx, id, input.version, (before) => {
      requireStatus(before, ['ORDERED', 'SCHEDULED'], 'This study has already been performed or cancelled.');
      return {
        data: { status: 'PERFORMED', performedAt: new Date(), performedBy: ctx.user.id, technicianNote: input.note },
        summary: `Performed ${before.studyName} (${before.accessionNumber})`,
        changes: { status: { from: before.status, to: 'PERFORMED' } },
      };
    });
  },

  async cancel(ctx: AuthedContext, id: string, input: CancelInput) {
    return radiologyService.change(ctx, id, input.version, (before) => {
      requireStatus(before, ['ORDERED', 'SCHEDULED'], 'A study cannot be cancelled once it has been performed.');
      return {
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: ctx.user.id, cancelReason: input.reason },
        summary: `Cancelled ${before.studyName} (${before.accessionNumber}): ${input.reason}`,
        changes: { status: { from: before.status, to: 'CANCELLED' } },
      };
    });
  },

  // Write or edit the draft report. Never after release: that needs an addendum.
  async saveReport(ctx: AuthedContext, id: string, input: ReportInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await forUpdate(ctx, id, input.version, tx);
      if (before.status === 'VERIFIED') throw businessRule('REPORT_RELEASED', 'This report has been released. Add an addendum to correct it.');
      requireStatus(before, ['PERFORMED', 'REPORTED'], 'Mark the study as performed before writing its report.');
      const now = new Date();
      if (before.report) {
        await repo.updateReport(before.id, { findings: input.findings, impression: input.impression, reportedBy: ctx.user.id, reportedAt: now, updatedBy: ctx.user.id }, tx);
      } else {
        await repo.createReport({ ...scope(ctx), ...stamp(ctx), orderId: before.id, findings: input.findings, impression: input.impression, status: 'DRAFT', reportedBy: ctx.user.id, reportedAt: now }, tx);
      }
      const after = await repo.update(before.id, { status: 'REPORTED', updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        {
          action: before.report ? 'update' : 'create',
          entity: 'radiology_report',
          entityId: before.id,
          patientId: before.patientId,
          summary: `${before.report ? 'Edited' : 'Wrote'} the draft report of ${before.studyName} (${before.accessionNumber})`,
          ...(before.status !== 'REPORTED' ? { changes: { status: { from: before.status, to: 'REPORTED' } } } : {}),
        },
        tx,
      );
      return after;
    });
    return radiologyService.detail(ctx, row);
  },

  // A second radiologist checks and releases the report. After this it never changes.
  async verify(ctx: AuthedContext, id: string, expectedVersion: number) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await forUpdate(ctx, id, expectedVersion, tx);
      requireStatus(before, ['REPORTED'], 'Only a written draft report can be verified.');
      if (!before.report) throw businessRule('REPORT_MISSING', 'Write the report before verifying it.');
      if (before.report.reportedBy === ctx.user.id) throw businessRule('SAME_PERSON_VERIFY', 'You wrote this report, so another radiologist must verify it.');
      const now = new Date();
      await repo.updateReport(before.id, { status: 'FINAL', verifiedBy: ctx.user.id, verifiedAt: now, updatedBy: ctx.user.id }, tx);
      const after = await repo.update(before.id, { status: 'VERIFIED', updatedBy: ctx.user.id }, expectedVersion, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'radiology_report',
          entityId: before.id,
          patientId: before.patientId,
          summary: `Verified and released the report of ${before.studyName} (${before.accessionNumber})`,
          changes: { status: { from: 'REPORTED', to: 'VERIFIED' } },
        },
        tx,
      );
      return after;
    });
    return radiologyService.detail(ctx, row);
  },

  // A correction to a released report. The report itself stays as released.
  async addAddendum(ctx: AuthedContext, id: string, input: AddendumInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await forUpdate(ctx, id, input.version, tx);
      requireStatus(before, ['VERIFIED'], 'Only a released report takes an addendum. Edit the draft instead.');
      await repo.createAddendum({ ...scope(ctx), ...stamp(ctx), orderId: before.id, text: input.text, reason: input.reason, addedBy: ctx.user.id, addedAt: new Date() }, tx);
      const after = await repo.update(before.id, { updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'create', entity: 'radiology_addendum', entityId: before.id, patientId: before.patientId, summary: `Added an addendum to the report of ${before.studyName} (${before.accessionNumber})${input.reason ? `: ${input.reason}` : ''}` },
        tx,
      );
      return after;
    });
    return radiologyService.detail(ctx, row);
  },

  async change(
    ctx: AuthedContext,
    id: string,
    version: number,
    plan: (before: RadiologyOrderRow) => { data: Parameters<typeof repo.update>[1]; summary: string; changes: Record<string, { from: unknown; to: unknown }> },
  ) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await forUpdate(ctx, id, version, tx);
      const { data, summary: text, changes } = plan(before);
      const after = await repo.update(id, { ...data, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'radiology_order', entityId: id, patientId: before.patientId, summary: text, changes }, tx);
      return after;
    });
    return radiologyService.detail(ctx, row);
  },
};
