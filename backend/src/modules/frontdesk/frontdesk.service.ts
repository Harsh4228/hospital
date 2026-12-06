import { auditService } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma } from '../../database/client.ts';
import type { FrontdeskVisitorPass } from '../../database/generated/client.ts';
import { appointmentsService } from '../appointments/index.ts';
import { bedsService } from '../beds/index.ts';
import { emergencyService } from '../emergency/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { frontdeskRepository as repo } from './frontdesk.repository.ts';
import { MAX_ACTIVE_VISITORS, type CreatePassInput, type ListPassesQuery } from './frontdesk.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const HOUR = 3_600_000;

type PatientRef = { id: string; mrn: string; fullName: string };

function toPass(p: FrontdeskVisitorPass, patient: PatientRef | undefined, now: Date) {
  // A pass read after its time but before the expiry sweep still reads as expired.
  const status = p.status === 'ISSUED' && p.validUntil < now ? 'EXPIRED' : p.status;
  return {
    id: p.id,
    passNumber: p.passNumber,
    kind: p.kind,
    patient: patient ?? { id: p.patientId, mrn: '', fullName: 'Unknown patient' },
    admissionId: p.admissionId,
    visitorName: p.visitorName,
    relation: p.relation,
    visitorPhone: p.visitorPhone,
    status,
    validFrom: p.validFrom,
    validUntil: p.validUntil,
    checkedInAt: p.checkedInAt,
    checkedOutAt: p.checkedOutAt,
    cancelledAt: p.cancelledAt,
    cancelReason: p.cancelReason,
    note: p.note,
    createdAt: p.createdAt,
    version: p.version,
  };
}

async function present(ctx: AuthedContext, row: FrontdeskVisitorPass) {
  const patients = await patientsService.briefs(ctx, [row.patientId]);
  return toPass(row, patients.get(row.patientId), new Date());
}

async function passOrThrow(ctx: AuthedContext, id: string, db = prisma) {
  const row = await repo.find(ctx.user.branchId, id, db);
  if (!row) throw notFound('Visitor pass');
  return row;
}

export const frontdeskService = {
  // ---- Enquiry ---------------------------------------------------------------------------------

  // Free beds by ward and bed type, for "is there a bed?" at the counter. No patient names.
  async bedAvailability(ctx: AuthedContext) {
    const counts = await bedsService.occupancyCounts(ctx);
    const wards = new Map<string, { wardId: string; wardName: string; free: number; occupied: number; reserved: number; cleaning: number; total: number }>();
    for (const c of counts) {
      const w = wards.get(c.wardId) ?? { wardId: c.wardId, wardName: c.wardName, free: 0, occupied: 0, reserved: 0, cleaning: 0, total: 0 };
      const key = c.status.toLowerCase() as 'free' | 'occupied' | 'reserved' | 'cleaning';
      w[key] += c.count;
      w.total += c.count;
      wards.set(c.wardId, w);
    }
    const list = [...wards.values()].sort((a, b) => a.wardName.localeCompare(b.wardName));
    return {
      wards: list,
      totals: list.reduce((t, w) => ({ free: t.free + w.free, total: t.total + w.total }), { free: 0, total: 0 }),
    };
  },

  // Doctors working today, their hours and how full they are.
  async doctorsToday(ctx: AuthedContext) {
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const date = todayIn(hospital.timezone);
    return { date, doctors: await appointmentsService.doctors(ctx, date) };
  },

  // "Where is my relative?": ward and bed if admitted, Emergency if there, or today's OPD token.
  // Audited as a read of the patient's record: the desk is telling someone where they are.
  async patientLocation(ctx: AuthedContext, patientId: string) {
    const patient = await patientsService.brief(ctx, patientId);
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const today = todayIn(hospital.timezone);
    const [admission, emergency, appointments] = await Promise.all([
      ipdService.currentLocation(ctx, patientId),
      emergencyService.currentLocation(ctx, patientId),
      appointmentsService.todayFor(ctx, patientId, today),
    ]);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'patient_location',
      entityId: patientId,
      patientId,
      summary: `Front desk looked up where ${patient.fullName} (${patient.mrn}) is`,
    });
    return {
      patient: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName, gender: patient.gender },
      deceased: !!patient.deceasedAt,
      admission,
      emergency,
      appointments,
    };
  },

  async summary(ctx: AuthedContext) {
    const [beds, inside] = await Promise.all([this.bedAvailability(ctx), repo.countInside(ctx.user.branchId)]);
    return { freeBeds: beds.totals.free, totalBeds: beds.totals.total, visitorsInside: inside };
  },

  // ---- Visitor passes ----------------------------------------------------------------------------

  async listPasses(ctx: AuthedContext, query: ListPassesQuery) {
    const now = new Date();
    await repo.expireOld(ctx.user.branchId, now);
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.list(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'visitor_pass', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed visitor passes of a patient' });
    }
    return toPage(rows.map((r) => toPass(r, patients.get(r.patientId), now)), total, query);
  },

  async getPass(ctx: AuthedContext, id: string) {
    const row = await passOrThrow(ctx, id);
    const pass = await present(ctx, row);
    await auditService.record(ctx, { action: 'read', entity: 'visitor_pass', entityId: id, patientId: row.patientId, summary: `Viewed visitor pass ${row.passNumber}` });
    return pass;
  },

  // Visitors only for admitted patients; two live visitor passes per patient, one attendant.
  async issuePass(ctx: AuthedContext, input: CreatePassInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    if (patient.deceasedAt) throw businessRule('PATIENT_DECEASED', 'This patient has died. Speak to the ward in charge.');
    const row = await prisma.$transaction(async (tx) => {
      await repo.lockPatient(patient.id, tx);
      const admissionId = await ipdService.openAdmissionId(ctx, patient.id, tx);
      if (!admissionId) throw businessRule('NOT_ADMITTED', `${patient.fullName} is not admitted. Visitor passes are for inpatients.`);
      const now = new Date();
      const live = await repo.countLive(patient.id, input.kind, now, tx);
      const limit = input.kind === 'ATTENDANT' ? 1 : MAX_ACTIVE_VISITORS;
      if (live >= limit) {
        throw businessRule(
          'PASS_LIMIT',
          input.kind === 'ATTENDANT'
            ? 'This patient already has an attendant. Check that pass out first.'
            : `Only ${MAX_ACTIVE_VISITORS} visitors at a time. Check one out, or wait until a pass expires.`,
        );
      }
      const hours = input.kind === 'ATTENDANT' && input.validHours === 4 ? 24 : input.validHours;
      const passNumber = await settingsService.nextId(ctx, 'visitor_pass', tx);
      const created = await repo.create(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          ...stamp(ctx),
          passNumber,
          kind: input.kind,
          patientId: patient.id,
          admissionId,
          visitorName: input.visitorName,
          relation: input.relation,
          visitorPhone: input.visitorPhone,
          validFrom: now,
          validUntil: new Date(now.getTime() + hours * HOUR),
          note: input.note,
        },
        tx,
      );
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'visitor_pass',
          entityId: created.id,
          patientId: patient.id,
          summary: `Issued ${input.kind === 'ATTENDANT' ? 'attendant' : 'visitor'} pass ${passNumber} to ${input.visitorName} for ${patient.fullName} (${patient.mrn})`,
        },
        tx,
      );
      return created;
    });
    return present(ctx, row);
  },

  async checkIn(ctx: AuthedContext, id: string, version: number) {
    return this.move(ctx, id, version, 'CHECKED_IN');
  },

  async checkOut(ctx: AuthedContext, id: string, version: number) {
    return this.move(ctx, id, version, 'CHECKED_OUT');
  },

  async cancel(ctx: AuthedContext, id: string, version: number, reason: string) {
    return this.move(ctx, id, version, 'CANCELLED', reason);
  },

  async move(ctx: AuthedContext, id: string, version: number, to: 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED', reason?: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await passOrThrow(ctx, id, tx);
      assertVersion('visitor pass', before, version);
      const now = new Date();
      const expired = before.status === 'EXPIRED' || (before.status === 'ISSUED' && before.validUntil < now);
      if (to === 'CHECKED_IN') {
        if (expired) throw businessRule('PASS_EXPIRED', 'This pass has expired. Issue a new one.');
        if (before.status !== 'ISSUED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a pass not yet used can be checked in.');
      }
      if (to === 'CHECKED_OUT' && before.status !== 'CHECKED_IN') throw businessRule('INVALID_STATUS_CHANGE', 'The visitor has not checked in.');
      if (to === 'CANCELLED' && before.status !== 'ISSUED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a pass not yet used can be cancelled. Check the visitor out instead.');
      const after = await repo.update(
        id,
        {
          status: to,
          ...(to === 'CHECKED_IN' ? { checkedInAt: now } : {}),
          ...(to === 'CHECKED_OUT' ? { checkedOutAt: now } : {}),
          ...(to === 'CANCELLED' ? { cancelledAt: now, cancelReason: reason ?? null } : {}),
          updatedBy: ctx.user.id,
        },
        version,
        tx,
      );
      const words = { CHECKED_IN: 'Checked in', CHECKED_OUT: 'Checked out', CANCELLED: 'Cancelled' }[to];
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'visitor_pass',
          entityId: id,
          patientId: before.patientId,
          summary: `${words} visitor pass ${before.passNumber}${reason ? `: ${reason}` : ''}`,
          changes: { status: { from: before.status, to } },
        },
        tx,
      );
      return after;
    });
    return present(ctx, row);
  },
};
