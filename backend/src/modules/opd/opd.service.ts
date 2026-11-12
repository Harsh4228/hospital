import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { dayRangeIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { OpdVisit } from '../../database/generated/client.ts';
import { appointmentsService } from '../appointments/index.ts';
import { usersService } from '../auth/index.ts';
import { billingService } from '../billing/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { opdRepository as repo } from './opd.repository.ts';
import type { ListVisitsQuery, UpdateVisitInput } from './opd.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
// Every row carries its tenant (hospital) and site (branch): see decision 0014.
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);

const ORDERABLE = ['LAB_TEST', 'IMAGING'];
const NOTE_FIELDS = ['complaints', 'examination', 'diagnosis', 'advice', 'followUpDate', 'admissionAdvised', 'admissionReason', 'medicines', 'orders'] as const;

type VisitRow = NonNullable<Awaited<ReturnType<typeof repo.find>>>;
type Patients = Map<string, { id: string; mrn: string; fullName: string }>;

// No clinical fields: front desk and billing staff read this shape.
function toSummary(v: OpdVisit & { _count: { orders: number } }, patients: Patients, doctors: Map<string, string>) {
  return {
    id: v.id,
    visitNumber: v.visitNumber,
    status: v.status,
    patient: patients.get(v.patientId) ?? { id: v.patientId, mrn: '', fullName: 'Unknown patient' },
    doctor: { id: v.doctorId, name: doctors.get(v.doctorId) ?? null },
    visitType: v.visitType as 'NEW' | 'FOLLOW_UP',
    orderCount: v._count.orders,
    startedAt: v.startedAt,
    completedAt: v.completedAt,
    billId: v.billId,
    version: v.version,
  };
}

async function visitOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const visit = await repo.find(ctx.user.branchId, id, db);
  if (!visit) throw notFound('Visit');
  return visit;
}

function assertInProgress(visit: Pick<OpdVisit, 'status'>) {
  if (visit.status !== 'IN_PROGRESS') throw businessRule('VISIT_COMPLETED', 'This visit is finished and can no longer be changed.');
}

async function present(ctx: AuthedContext, v: VisitRow, db: Db = prisma) {
  const [patient, doctors, prescriber, users] = await Promise.all([
    patientsService.brief(ctx, v.patientId, db),
    staffService.names(ctx, [v.doctorId]),
    staffService.prescriber(ctx, v.doctorId, db),
    usersService.names(ctx, [v.completedBy]),
  ]);
  return {
    ...toSummary(v, new Map([[patient.id, { id: patient.id, mrn: patient.mrn, fullName: patient.fullName }]]), doctors),
    appointmentId: v.appointmentId,
    patientDetails: { gender: patient.gender, dateOfBirth: patient.dateOfBirth },
    doctorDetails: { qualifications: prescriber.qualifications, specialty: prescriber.specialty, registrationNumber: prescriber.registrationNumber },
    complaints: v.complaints,
    examination: v.examination,
    diagnosis: v.diagnosis,
    advice: v.advice,
    followUpDate: isoDate(v.followUpDate),
    admissionAdvised: v.admissionAdvised,
    admissionReason: v.admissionReason,
    medicines: v.medicines.map(({ id, medicine, dose, frequency, duration, instructions }) => ({ id, medicine, dose, frequency, duration, instructions })),
    orders: v.orders.map(({ id, serviceId, code, name, category, note }) => ({ id, serviceId, code, name, category, note })),
    completedBy: v.completedBy ? { id: v.completedBy, name: users.get(v.completedBy) ?? null } : null,
  };
}

// Orders must be active lab or imaging services from the master; code and name are copied.
async function orderRows(ctx: AuthedContext, visitId: string, orders: NonNullable<UpdateVisitInput['orders']>, db: Db) {
  const ids = orders.map((o) => o.serviceId);
  if (new Set(ids).size !== ids.length) throw businessRule('INVALID_ORDER', 'The same test is ordered twice.');
  const services = await settingsService.pricedServices(ctx, ids, db);
  return orders.map((order, position) => {
    const service = services.get(order.serviceId);
    if (!service || !service.isActive || !ORDERABLE.includes(service.category)) throw businessRule('INVALID_ORDER', 'Order only active lab tests and imaging from the service master.');
    return { ...scope(ctx), ...stamp(ctx), visitId, serviceId: service.id, code: service.code, name: service.name, category: service.category, note: order.note, position };
  });
}

export const opdService = {
  // One visit per appointment: starting again returns the visit already started.
  async start(ctx: AuthedContext, appointmentId: string) {
    return prisma.$transaction(async (tx) => {
      await repo.lockAppointment(appointmentId, tx);
      const existing = await repo.findByAppointment(ctx.user.branchId, appointmentId, tx);
      if (existing) return present(ctx, existing, tx);
      const appointment = await appointmentsService.beginConsultation(ctx, appointmentId, tx);
      const visitNumber = await settingsService.nextId(ctx, 'opd_visit', tx);
      const visit = await repo.create(
        { ...scope(ctx), ...stamp(ctx), visitNumber, appointmentId, patientId: appointment.patientId, doctorId: appointment.doctorId, visitType: appointment.visitType },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'opd_visit', entityId: visit.id, patientId: visit.patientId, summary: `Started OPD visit ${visitNumber}` }, tx);
      return present(ctx, visit, tx);
    });
  },

  async list(ctx: AuthedContext, query: ListVisitsQuery) {
    const range = query.date ? dayRangeIn((await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone, query.date) : {};
    const { rows, total } = await repo.list(ctx.user.branchId, query, range);
    const [patients, doctors] = await Promise.all([patientsService.briefs(ctx, rows.map((r) => r.patientId)), staffService.names(ctx, rows.map((r) => r.doctorId))]);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'opd_visit', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed the list of OPD visits' });
    }
    return toPage(rows.map((r) => toSummary(r, patients, doctors)), total, query);
  },

  async get(ctx: AuthedContext, id: string) {
    const visit = await visitOrThrow(ctx, id);
    const result = await present(ctx, visit);
    await auditService.record(ctx, { action: 'read', entity: 'opd_visit', entityId: id, patientId: visit.patientId, summary: `Viewed OPD visit ${visit.visitNumber}` });
    return result;
  },

  async save(ctx: AuthedContext, id: string, input: UpdateVisitInput) {
    return prisma.$transaction(async (tx) => {
      const before = await visitOrThrow(ctx, id, tx);
      assertVersion('visit', before, input.version);
      assertInProgress(before);
      if (input.medicines) {
        await repo.replaceMedicines(id, input.medicines.map((m, position) => ({ ...scope(ctx), ...stamp(ctx), ...m, visitId: id, position })), tx);
      }
      if (input.orders) await repo.replaceOrders(id, await orderRows(ctx, id, input.orders, tx), tx);
      const after = await repo.update(
        id,
        {
          complaints: input.complaints,
          examination: input.examination,
          diagnosis: input.diagnosis,
          advice: input.advice,
          followUpDate: input.followUpDate === undefined ? undefined : input.followUpDate && toDate(input.followUpDate),
          admissionAdvised: input.admissionAdvised,
          admissionReason: input.admissionAdvised === false ? null : input.admissionReason,
          updatedBy: ctx.user.id,
        },
        tx,
        input.version,
      );
      // Names the fields only: clinical notes stay out of the audit log.
      const fields = NOTE_FIELDS.filter((f) => input[f] !== undefined);
      await auditService.record(ctx, { action: 'update', entity: 'opd_visit', entityId: id, patientId: before.patientId, summary: `Saved OPD visit ${before.visitNumber}: ${fields.join(', ') || 'no fields'}` }, tx);
      return present(ctx, after, tx);
    });
  },

  // Locks the record and completes the appointment together.
  async complete(ctx: AuthedContext, id: string, input: { version: number }) {
    return prisma.$transaction(async (tx) => {
      const before = await visitOrThrow(ctx, id, tx);
      assertVersion('visit', before, input.version);
      assertInProgress(before);
      if (!before.diagnosis) throw businessRule('DIAGNOSIS_REQUIRED', 'Enter the diagnosis before finishing the visit.');
      if (before.admissionAdvised && !before.admissionReason) throw businessRule('ADMISSION_REASON_REQUIRED', 'Give the reason for advising admission.');
      const after = await repo.update(id, { status: 'COMPLETED', completedAt: new Date(), completedBy: ctx.user.id, updatedBy: ctx.user.id }, tx, input.version);
      await appointmentsService.finishConsultation(ctx, before.appointmentId, tx);
      await auditService.record(ctx, { action: 'update', entity: 'opd_visit', entityId: id, patientId: before.patientId, summary: `Finished OPD visit ${before.visitNumber}`, changes: { status: { from: 'IN_PROGRESS', to: 'COMPLETED' } } }, tx);
      await publish(
        ctx,
        {
          name: 'OpdVisitCompleted',
          visitId: id,
          patientId: before.patientId,
          doctorId: before.doctorId,
          branchId: ctx.user.branchId,
          hospitalId: ctx.user.hospitalId,
          // Service ids, not opd_order ids: Lab matches them against lab_test.service_id.
          serviceIds: before.orders.map((o) => o.serviceId),
        },
        tx,
      );
      return present(ctx, after, tx);
    });
  },

  // A draft bill with the doctor's fee and the tests ordered, once per visit.
  async makeBill(ctx: AuthedContext, id: string, input: { version: number }) {
    return prisma.$transaction(async (tx) => {
      const visit = await visitOrThrow(ctx, id, tx);
      assertVersion('visit', visit, input.version);
      if (visit.status !== 'COMPLETED') throw businessRule('VISIT_NOT_COMPLETED', 'Finish the visit before making its bill.');
      if (visit.billId) throw businessRule('ALREADY_BILLED', 'This visit already has a bill.');
      const [feeMinor, doctor] = await Promise.all([staffService.consultationFee(ctx, visit.doctorId, visit.visitType, tx), staffService.prescriber(ctx, visit.doctorId, tx)]);
      const serviceIds = visit.orders.map((o) => o.serviceId);
      if (!feeMinor && serviceIds.length === 0) throw businessRule('NOTHING_TO_BILL', "This doctor has no fee set for this visit type and no tests were ordered. Set the fee on the doctor's staff profile, or make the bill by hand.");
      const billId = await billingService.createVisitBill(
        ctx,
        { patientId: visit.patientId, note: `OPD visit ${visit.visitNumber}`, fee: feeMinor ? { name: `Consultation: ${doctor.fullName}`, priceMinor: feeMinor } : null, serviceIds },
        tx,
      );
      await repo.update(id, { billId, updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'opd_visit', entityId: id, patientId: visit.patientId, summary: `Made a draft bill for OPD visit ${visit.visitNumber}` }, tx);
      return { billId };
    });
  },

  // ---- For reports (read-only aggregates, no patient data) ----

  // Visits started in [start, end), and how many of them are finished.
  async visitCounts(ctx: AuthedContext, range: { start: Date; end: Date }) {
    return repo.countStarted(ctx.user.branchId, range);
  },

  // When billing cancels a visit's draft bill, inside its transaction: the visit can be billed again.
  async releaseBill(ctx: AuthedContext, billId: string, tx: Db) {
    const visit = await repo.findByBill(ctx.user.branchId, billId, tx);
    if (!visit) return;
    await repo.update(visit.id, { billId: null, updatedBy: ctx.user.id }, tx);
    await auditService.record(ctx, { action: 'update', entity: 'opd_visit', entityId: visit.id, patientId: visit.patientId, summary: `Bill of OPD visit ${visit.visitNumber} cancelled; the visit can be billed again` }, tx);
  },

  // billId -> the visit's doctor, for bills made from OPD visits.
  async doctorsForBills(ctx: AuthedContext, billIds: string[]) {
    const unique = [...new Set(billIds)];
    const rows = unique.length > 0 ? await repo.doctorsForBills(ctx.user.branchId, unique) : [];
    return new Map(rows.flatMap((r) => (r.billId ? [[r.billId, r.doctorId] as const] : [])));
  },

  // For pharmacy: completed OPD visits that hold medicines to dispense
  async listCompletedPrescriptions(
    ctx: AuthedContext,
    query: { doctorId?: string; date?: string; search?: string; page: number; pageSize: number },
  ) {
    return repo.listCompletedVisitsWithPrescriptions(ctx.user.branchId, query);
  },

  async findCompletedVisit(ctx: AuthedContext, visitId: string) {
    return repo.findCompletedVisit(ctx.user.branchId, visitId);
  },
};
