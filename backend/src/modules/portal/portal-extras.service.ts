import { auditService } from '../../audit/index.ts';
import { AppError, businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext, RequestContext } from '../../common/request-context.ts';
import { todayIn, zonedTime } from '../../common/time-zone.ts';
import { prisma } from '../../database/client.ts';
import type { PortalFamilyLink, PortalFeedback, PortalLink } from '../../database/generated/client.ts';
import { appointmentsService } from '../appointments/index.ts';
import { ipdService } from '../ipd/index.ts';
import { labService } from '../lab/index.ts';
import { opdService } from '../opd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { portalExtrasRepository as repo } from './portal.repository.ts';
import type {
  BookInput,
  CancelBookingInput,
  DecideFamilyLinkInput,
  FamilyRequestInput,
  FeedbackInput,
  ListFamilyLinksQuery,
  ListFeedbackQuery,
} from './portal.schemas.ts';
import { patientActor, portalSession } from './portal.service.ts';

// A patient can cancel their own booking until this many hours before it starts.
export const CANCEL_CUTOFF_HOURS = 2;
// How far ahead a patient can book online.
export const BOOKING_DAYS_AHEAD = 60;

type Session = { link: PortalLink; ctx: AuthedContext };

const sessionEndedForPatient = () => new AppError(403, 'NOT_YOUR_RECORD', 'You can see only your own records and those of family members the hospital has linked to you.');

// Whose records this request is about: the patient themself, or a family member whose link the
// front desk approved. Every patient-side read and write passes through here.
async function whose(session: Session, patientId: string | undefined) {
  const own = session.link.patientId;
  if (!patientId || patientId === own) return own;
  const family = await repo.findFamily(own, patientId);
  if (!family || family.status !== 'APPROVED') throw sessionEndedForPatient();
  return patientId;
}

async function readAudit(session: Session, patientId: string, entity: string, summary: string, entityId?: string) {
  await auditService.record(session.ctx, { action: 'read', entity, entityId: entityId ?? patientId, patientId, summary, actor: patientActor(session.link) });
}

// The appointments service checks this permission before cancelling; the portal has already
// checked that the booking is the patient's own and before the cut-off.
const withBooking = (ctx: AuthedContext): AuthedContext => ({ ...ctx, user: { ...ctx.user, permissions: new Set(['appointments.book']) } });

function toFamilyLink(row: PortalFamilyLink, names: Map<string, { mrn: string; fullName: string }>) {
  const account = names.get(row.accountPatientId);
  const member = names.get(row.memberPatientId);
  return {
    id: row.id,
    account: { id: row.accountPatientId, fullName: account?.fullName ?? 'Unknown patient', mrn: account?.mrn ?? '' },
    member: { id: row.memberPatientId, fullName: member?.fullName ?? 'Unknown patient', mrn: member?.mrn ?? '' },
    relation: row.relation,
    status: row.status,
    requestedAt: row.requestedAt,
    decidedAt: row.decidedAt,
    decisionNote: row.decisionNote,
    version: row.version,
  };
}

function toFeedback(row: PortalFeedback, names: Map<string, { mrn: string; fullName: string }>) {
  const p = names.get(row.patientId);
  return {
    id: row.id,
    patient: { id: row.patientId, fullName: p?.fullName ?? 'Unknown patient', mrn: p?.mrn ?? '' },
    sentByPatientId: row.accountPatientId,
    appointmentId: row.appointmentId,
    kind: row.kind,
    category: row.category,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt,
  };
}

export const portalExtrasService = {
  // ---- Patient: booking ----

  async departments(request: RequestContext, token: string | undefined) {
    const { ctx } = await portalSession(request, token);
    const page = await settingsService.listDepartments(ctx, { kind: 'CLINICAL', isActive: true, page: 1, pageSize: 100, search: undefined, sort: undefined });
    return page.data.map((d) => ({ id: d.id, name: d.name }));
  },

  async doctors(request: RequestContext, token: string | undefined, query: { date: string; departmentId?: string }) {
    const { ctx } = await portalSession(request, token);
    const doctors = await appointmentsService.doctors(ctx, query.date, query.departmentId);
    return doctors
      .filter((d) => d.slots > 0)
      .map((d) => ({ id: d.id, fullName: d.fullName, specialty: d.specialty, department: d.department, onLeave: d.onLeave, freeSlots: Math.max(0, d.slots - d.booked) }));
  },

  async slots(request: RequestContext, token: string | undefined, query: { doctorId: string; date: string }) {
    const { ctx } = await portalSession(request, token);
    const result = await appointmentsService.slots(ctx, query.doctorId, query.date);
    return { date: result.date, doctor: { id: result.doctor.id, fullName: result.doctor.fullName }, slots: result.slots.map((s) => ({ time: s.time, available: s.available })) };
  },

  // Coming bookings of the patient (or an approved family member), soonest first.
  async bookings(request: RequestContext, token: string | undefined, patientId?: string) {
    const session = await portalSession(request, token);
    const id = await whose(session, patientId);
    const { timezone } = await settingsService.getHospitalSummary(session.link.hospitalId);
    const page = await appointmentsService.list(session.ctx, { patientId: id, from: todayIn(timezone), page: 1, pageSize: 50, search: undefined, sort: undefined });
    const cutoff = Date.now() + CANCEL_CUTOFF_HOURS * 3_600_000;
    await readAudit(session, id, 'appointment', 'Patient viewed their coming appointments in the portal');
    return page.data
      .filter((a) => a.status === 'BOOKED' || a.status === 'CHECKED_IN')
      .map((a) => ({
        id: a.id,
        date: a.date,
        time: a.time,
        doctorName: a.doctor.name,
        tokenNumber: a.tokenNumber,
        status: a.status,
        canCancel: a.status === 'BOOKED' && !!a.startAt && new Date(a.startAt).getTime() > cutoff,
      }))
      .sort((x, y) => `${x.date}${x.time ?? ''}`.localeCompare(`${y.date}${y.time ?? ''}`));
  },

  async book(request: RequestContext, token: string | undefined, input: BookInput) {
    const session = await portalSession(request, token);
    const id = await whose(session, input.patientId);
    const { timezone } = await settingsService.getHospitalSummary(session.link.hospitalId);
    const last = zonedTime(timezone, todayIn(timezone));
    last.setUTCDate(last.getUTCDate() + BOOKING_DAYS_AHEAD);
    if (zonedTime(timezone, input.date).getTime() > last.getTime()) throw businessRule('TOO_FAR_AHEAD', `You can book up to ${BOOKING_DAYS_AHEAD} days ahead.`);
    // The same slot rules as the desk: on duty, a real slot, still ahead, and free.
    const appointment = await appointmentsService.book(session.ctx, {
      patientId: id,
      doctorId: input.doctorId,
      date: input.date,
      time: input.time,
      kind: 'SCHEDULED',
      visitType: 'NEW',
      reason: input.reason,
      note: 'Booked by the patient online',
      channel: 'ONLINE',
      mode: 'IN_PERSON',
      videoLink: null,
      notifyPatient: true,
    });
    await auditService.record(session.ctx, {
      action: 'create',
      entity: 'appointment',
      entityId: appointment.id,
      patientId: id,
      summary: `Patient booked online with ${appointment.doctor.name ?? 'a doctor'} on ${input.date} at ${input.time}`,
      actor: patientActor(session.link),
    });
    return { id: appointment.id, date: appointment.date, time: appointment.time, doctorName: appointment.doctor.name, tokenNumber: appointment.tokenNumber, status: appointment.status, canCancel: true };
  },

  async cancelBooking(request: RequestContext, token: string | undefined, appointmentId: string, input: CancelBookingInput) {
    const session = await portalSession(request, token);
    const id = await whose(session, input.patientId);
    const appointment = await appointmentsService.get(session.ctx, appointmentId);
    if (appointment.patient.id !== id) throw notFound('Appointment');
    if (appointment.status !== 'BOOKED') throw businessRule('CANNOT_CANCEL', 'This appointment can no longer be cancelled online. Please call the hospital.');
    if (!appointment.startAt || appointment.startAt.getTime() <= Date.now() + CANCEL_CUTOFF_HOURS * 3_600_000) {
      throw businessRule('TOO_LATE_TO_CANCEL', `Online cancelling closes ${CANCEL_CUTOFF_HOURS} hours before the appointment. Please call the hospital.`);
    }
    const after = await appointmentsService.changeStatus(withBooking(session.ctx), appointmentId, { status: 'CANCELLED', reason: `Cancelled by the patient online: ${input.reason}`, version: appointment.version });
    await auditService.record(session.ctx, {
      action: 'update',
      entity: 'appointment',
      entityId: appointmentId,
      patientId: id,
      summary: 'Patient cancelled their appointment online',
      actor: patientActor(session.link),
    });
    return { id: after.id, date: after.date, time: after.time, doctorName: after.doctor.name, tokenNumber: after.tokenNumber, status: after.status, canCancel: false };
  },

  // ---- Patient: records ----

  async labReports(request: RequestContext, token: string | undefined, patientId?: string) {
    const session = await portalSession(request, token);
    const id = await whose(session, patientId);
    const page = await labService.listOrders(session.ctx, { patientId: id, status: 'VERIFIED', page: 1, pageSize: 50, search: undefined, source: undefined, from: undefined, to: undefined, outsource: undefined });
    await readAudit(session, id, 'lab_order', 'Patient viewed their lab reports in the portal');
    return page.data.map((o) => ({ id: o.id, orderNumber: o.orderNumber, verifiedAt: o.verifiedAt, doctorName: o.orderingDoctorName, testCount: o.itemCount, hasAbnormal: o.hasAbnormal }));
  },

  // Only a verified report; results that were replaced are not shown.
  async labReport(request: RequestContext, token: string | undefined, orderId: string, patientId?: string) {
    const session = await portalSession(request, token);
    const id = await whose(session, patientId);
    const order = await labService.getOrder(session.ctx, orderId);
    if (order.patientId !== id || order.status !== 'VERIFIED') throw notFound('Lab report');
    await readAudit(session, id, 'lab_order', `Patient viewed lab report ${order.orderNumber} in the portal`, order.id);
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      verifiedAt: order.verifiedAt,
      doctorName: order.orderingDoctorName,
      tests: order.items.map((item) => ({
        name: item.testName,
        results: item.results.map((r) => ({ name: r.parameterName, value: r.value, unit: r.unit, referenceRange: r.referenceRange, flag: r.flag })),
      })),
    };
  },

  // The latest 10 finished OPD visits with their medicines and advice.
  async prescriptions(request: RequestContext, token: string | undefined, patientId?: string) {
    const session = await portalSession(request, token);
    const id = await whose(session, patientId);
    const page = await opdService.list(session.ctx, { patientId: id, status: 'COMPLETED', page: 1, pageSize: 10, search: undefined, sort: undefined, date: undefined, doctorId: undefined, toBill: undefined });
    const visits = await Promise.all(page.data.map((v) => opdService.get(session.ctx, v.id)));
    await readAudit(session, id, 'opd_visit', 'Patient viewed their prescriptions in the portal');
    return visits
      .filter((v) => v.patient.id === id)
      .map((v) => ({
        visitId: v.id,
        visitNumber: v.visitNumber,
        date: v.completedAt ?? v.startedAt,
        doctorName: v.doctor.name,
        diagnosis: v.diagnosis,
        advice: v.advice,
        followUpDate: v.followUpDate,
        medicines: v.medicines.map((m) => ({ medicine: m.medicine, dose: m.dose, frequency: m.frequency, duration: m.duration, instructions: m.instructions })),
      }));
  },

  async dischargeSummaries(request: RequestContext, token: string | undefined, patientId?: string) {
    const session = await portalSession(request, token);
    const id = await whose(session, patientId);
    const list = await ipdService.listAdmissions(session.ctx, { patientId: id, status: 'DISCHARGED', page: 1, pageSize: 10, search: undefined, wardId: undefined, doctorId: undefined });
    const admissions = await Promise.all(list.data.map((a) => ipdService.getAdmission(session.ctx, a.id).then((r) => r.data)));
    await readAudit(session, id, 'ipd_discharge_summary', 'Patient viewed their discharge summaries in the portal');
    return admissions
      .filter((a) => a.patientId === id && a.dischargeSummary)
      .map((a) => ({
        admissionNumber: a.admissionNumber,
        admittedAt: a.admittedAt,
        dischargedAt: a.dischargedAt,
        doctorName: a.admittingDoctorName,
        departmentName: a.departmentName,
        finalDiagnosis: a.dischargeSummary!.finalDiagnosis,
        treatmentGiven: a.dischargeSummary!.treatmentGiven,
        conditionAtDischarge: a.dischargeSummary!.conditionAtDischarge,
        followUpAdvice: a.dischargeSummary!.followUpAdvice,
        medicinesAdvice: a.dischargeSummary!.medicinesAdvice,
        signedByName: a.dischargeSummary!.signedByName,
        signedAt: a.dischargeSummary!.signedAt,
      }));
  },

  // ---- Patient: feedback ----

  async sendFeedback(request: RequestContext, token: string | undefined, input: FeedbackInput) {
    const session = await portalSession(request, token);
    const id = await whose(session, input.patientId);
    if (input.appointmentId) {
      const appointment = await appointmentsService.get(session.ctx, input.appointmentId).catch(() => null);
      if (!appointment || appointment.patient.id !== id) throw businessRule('INVALID_VISIT', 'Choose one of your own visits, or leave it empty.');
    }
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createFeedback(
        {
          hospitalId: session.link.hospitalId,
          branchId: session.link.branchId,
          patientId: id,
          accountPatientId: session.link.patientId,
          appointmentId: input.appointmentId,
          kind: input.kind,
          category: input.category,
          rating: input.rating,
          comment: input.comment,
        },
        tx,
      );
      await auditService.record(
        session.ctx,
        { action: 'create', entity: 'portal_feedback', entityId: created.id, patientId: id, summary: `Patient sent ${input.kind === 'COMPLAINT' ? 'a complaint' : 'feedback'} (${input.rating} of 5)`, actor: patientActor(session.link) },
        tx,
      );
      return created;
    });
    return { id: row.id, kind: row.kind, category: row.category, rating: row.rating, createdAt: row.createdAt };
  },

  // ---- Patient: family ----

  async family(request: RequestContext, token: string | undefined) {
    const session = await portalSession(request, token);
    const rows = await repo.familyFor(session.link.patientId);
    const names = await patientsService.briefs(session.ctx, rows.flatMap((r) => [r.accountPatientId, r.memberPatientId]));
    await readAudit(session, session.link.patientId, 'portal_family_link', 'Patient viewed their linked family members');
    return rows.map((r) => {
      const link = toFamilyLink(r, names);
      return { id: link.id, member: link.member, relation: link.relation, status: link.status, requestedAt: link.requestedAt };
    });
  },

  // The patient names a family member by their hospital number and date of birth. Nothing is
  // visible until the front desk approves.
  async requestFamily(request: RequestContext, token: string | undefined, input: FamilyRequestInput) {
    const session = await portalSession(request, token);
    const found = await patientsService.search(session.ctx, { search: input.mrn, page: 1, pageSize: 5, sort: undefined, category: undefined });
    const member = found.data.find((p) => p.mrn.toUpperCase() === input.mrn.toUpperCase() && p.dateOfBirth === input.dateOfBirth);
    if (!member) throw businessRule('FAMILY_NOT_FOUND', 'We could not find a patient with that hospital number and date of birth.');
    if (member.id === session.link.patientId) throw businessRule('FAMILY_IS_SELF', 'That is your own record.');

    const row = await prisma.$transaction(async (tx) => {
      const existing = await repo.findFamily(session.link.patientId, member.id, tx);
      if (existing && (existing.status === 'REQUESTED' || existing.status === 'APPROVED')) return existing;
      const saved = existing
        ? await repo.updateFamily(existing.id, { status: 'REQUESTED', relation: input.relation, requestedAt: new Date(), decidedAt: null, decidedBy: null, decisionNote: null }, existing.version, tx)
        : await repo.createFamily(
            { hospitalId: session.link.hospitalId, branchId: session.link.branchId, accountPatientId: session.link.patientId, memberPatientId: member.id, relation: input.relation },
            tx,
          );
      await auditService.record(
        session.ctx,
        { action: 'create', entity: 'portal_family_link', entityId: saved.id, patientId: member.id, summary: `Patient asked to see the records of a family member (${input.relation})`, actor: patientActor(session.link) },
        tx,
      );
      return saved;
    });
    return { id: row.id, member: { id: member.id, fullName: member.fullName, mrn: member.mrn }, relation: row.relation, status: row.status, requestedAt: row.requestedAt };
  },

  // ---- Staff: family link approvals ----

  async listFamilyLinks(ctx: AuthedContext, query: ListFamilyLinksQuery) {
    const { rows, total } = await repo.listFamily(ctx.user.branchId, query);
    const names = await patientsService.briefs(ctx, rows.flatMap((r) => [r.accountPatientId, r.memberPatientId]));
    return toPage(rows.map((r) => toFamilyLink(r, names)), total, query);
  },

  async decideFamilyLink(ctx: AuthedContext, id: string, decision: 'APPROVED' | 'REJECTED' | 'REVOKED', input: DecideFamilyLinkInput) {
    const from = decision === 'REVOKED' ? 'APPROVED' : 'REQUESTED';
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findFamilyById(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Family link');
      assertVersion('family link', before, input.version);
      if (before.status !== from) throw businessRule('INVALID_STATUS_CHANGE', decision === 'REVOKED' ? 'Only an approved link can be switched off.' : 'This request has already been decided.');
      const after = await repo.updateFamily(id, { status: decision, decidedAt: new Date(), decidedBy: ctx.user.id, decisionNote: input.note, updatedBy: ctx.user.id }, input.version, tx);
      const words = { APPROVED: 'Approved', REJECTED: 'Turned down', REVOKED: 'Switched off' }[decision];
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'portal_family_link',
          entityId: id,
          patientId: before.memberPatientId,
          summary: `${words} a family link (${before.relation}) to see this patient's records in the portal`,
          changes: { status: { from: before.status, to: decision } },
        },
        tx,
      );
      return after;
    });
    const names = await patientsService.briefs(ctx, [row.accountPatientId, row.memberPatientId]);
    return toFamilyLink(row, names);
  },

  // ---- Staff (and the crm module): feedback ----

  // For crm: portalService.listFeedback(ctx, query) -> { data, meta }. Reads are audited per patient.
  async listFeedback(ctx: AuthedContext, query: ListFeedbackQuery) {
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const to = query.to ? zonedTime(timezone, query.to) : undefined;
    if (to) to.setUTCDate(to.getUTCDate() + 1);
    const { rows, total } = await repo.listFeedback(ctx.user.branchId, { ...query, from: query.from ? zonedTime(timezone, query.from) : undefined, to });
    const names = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
    await auditService.recordMany(
      ctx,
      [...new Set(rows.map((r) => r.patientId))].map((patientId) => ({ action: 'read' as const, entity: 'portal_feedback', entityId: patientId, patientId, summary: 'Viewed patient feedback' })),
    );
    return toPage(rows.map((r) => toFeedback(r, names)), total, query);
  },
};
