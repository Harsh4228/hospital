import { randomBytes } from 'node:crypto';
import { auditService } from '../../audit/index.ts';
import { env } from '../../config/env.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { localParts, todayIn, zonedTime } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { Appointment } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { outboundService } from '../notifications/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { appointmentsRepository as repo } from './appointments.repository.ts';
import type { ChangeStatusInput, CreateAppointmentInput, ListAppointmentsQuery, RescheduleInput, VideoLinkInput } from './appointments.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
// Every row carries its tenant (hospital) and site (branch): see decision 0014.
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

type Status = Appointment['status'];
type DoctorOn = Awaited<ReturnType<typeof staffService.doctorsOn>>[number];
type Session = DoctorOn['sessions'][number];

// ---- Slots -----------------------------------------------------------------------------------

// The slots of a day's sessions: from each session's start, one every slotMinutes, as long as the
// whole slot ends by the session's end. 09:00-10:00 at 15 minutes is 09:00, 09:15, 09:30, 09:45.
export function slotTimes(sessions: Session[]) {
  const slots: { minute: number; time: string; slotMinutes: number; room: string | null }[] = [];
  for (const s of sessions) {
    for (let minute = s.startMinute; minute + s.slotMinutes <= s.endMinute; minute += s.slotMinutes) {
      slots.push({ minute, time: clock(minute), slotMinutes: s.slotMinutes, room: s.room });
    }
  }
  return slots.sort((a, b) => a.minute - b.minute);
}

// Which status may follow which, and who may make the change.
export const TRANSITIONS: Record<Status, Partial<Record<Status, 'appointments.book' | 'appointments.consult'>>> = {
  BOOKED: { CHECKED_IN: 'appointments.book', NO_SHOW: 'appointments.book', CANCELLED: 'appointments.book' },
  CHECKED_IN: { IN_CONSULTATION: 'appointments.consult', CANCELLED: 'appointments.book' },
  IN_CONSULTATION: { COMPLETED: 'appointments.consult' },
  COMPLETED: {},
  NO_SHOW: {},
  CANCELLED: {},
};

const STATUS_WORDS: Record<Status, string> = {
  BOOKED: 'booked',
  CHECKED_IN: 'checked in',
  IN_CONSULTATION: 'called in',
  COMPLETED: 'completed',
  NO_SHOW: 'marked as no-show',
  CANCELLED: 'cancelled',
};

// ---- Mapping ---------------------------------------------------------------------------------

type Lookups = {
  patients: Map<string, { id: string; mrn: string; fullName: string }>;
  doctors: Map<string, string>;
  users: Map<string, string>;
  timezone: string;
};

function toAppointment(a: Appointment, l: Lookups) {
  return {
    id: a.id,
    patient: l.patients.get(a.patientId) ?? { id: a.patientId, mrn: '', fullName: 'Unknown patient' },
    doctor: { id: a.doctorId, name: l.doctors.get(a.doctorId) ?? null },
    date: isoDate(a.date),
    time: a.startAt ? localParts(l.timezone, a.startAt).time : null,
    startAt: a.startAt,
    slotMinutes: a.slotMinutes,
    room: a.room,
    kind: a.kind,
    visitType: a.visitType as 'NEW' | 'FOLLOW_UP',
    tokenNumber: a.tokenNumber,
    status: a.status,
    channel: a.channel,
    mode: a.mode,
    videoLink: a.videoLink,
    remindedAt: a.remindedAt,
    reason: a.reason,
    note: a.note,
    cancelReason: a.cancelReason,
    checkedInAt: a.checkedInAt,
    startedAt: a.startedAt,
    completedAt: a.completedAt,
    cancelledAt: a.cancelledAt,
    bookedBy: a.createdBy ? { id: a.createdBy, name: l.users.get(a.createdBy) ?? null } : null,
    createdAt: a.createdAt,
    version: a.version,
  };
}

async function lookups(ctx: AuthedContext, rows: Appointment[]): Promise<Lookups> {
  const [patients, doctors, users, hospital] = await Promise.all([
    patientsService.briefs(ctx, rows.map((r) => r.patientId)),
    staffService.names(ctx, rows.map((r) => r.doctorId)),
    usersService.names(ctx, rows.map((r) => r.createdBy)),
    settingsService.getHospitalSummary(ctx.user.hospitalId),
  ]);
  return { patients, doctors, users, timezone: hospital.timezone };
}

async function present(ctx: AuthedContext, row: Appointment) {
  return toAppointment(row, await lookups(ctx, [row]));
}

async function timezoneOf(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
}

async function doctorOrThrow(ctx: AuthedContext, doctorId: string, date: string, db: Db = prisma) {
  const [doctor] = await staffService.doctorsOn(ctx, date, { doctorId }, db);
  if (!doctor) throw businessRule('INVALID_DOCTOR', 'Choose an active doctor.');
  return doctor;
}

async function appointmentOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.find(ctx.user.branchId, id, db);
  if (!row) throw notFound('Appointment');
  return row;
}

// The slot a booking asks for, checked against the doctor's day: on duty, a real slot, still
// ahead, and free.
async function claimSlot(ctx: AuthedContext, doctor: DoctorOn, date: string, time: string, timezone: string, excludeId: string | null, db: Db) {
  if (doctor.onLeave) throw businessRule('DOCTOR_ON_LEAVE', `${doctor.fullName} is on leave that day.`);
  const slot = slotTimes(doctor.sessions).find((s) => s.time === time);
  if (!slot) throw businessRule('NOT_A_SLOT', `${time} is not one of ${doctor.fullName}'s slots that day.`);
  const startAt = zonedTime(timezone, date, time);
  if (startAt.getTime() <= Date.now()) throw businessRule('SLOT_IN_PAST', 'That time has already passed. Choose a later slot, or add the patient as a walk-in.');
  const taken = await repo.takenStarts(doctor.id, date, excludeId, db);
  if (taken.has(startAt.getTime())) throw businessRule('SLOT_TAKEN', `${time} has just been booked. Choose another slot.`);
  return { startAt, slotMinutes: slot.slotMinutes, room: slot.room };
}

// Each doctor's day as the staff module has it, and as the API shows it (with counts).
async function doctorDays(ctx: AuthedContext, date: string, filter: { doctorId?: string; departmentId?: string }) {
  const doctors = await staffService.doctorsOn(ctx, date, filter);
  const counts = await repo.countsByDoctor(ctx.user.branchId, date, doctors.map((d) => d.id));
  const count = (doctorId: string, kind: 'SCHEDULED' | 'WALK_IN') => counts.find((c) => c.doctorId === doctorId && c.kind === kind)?._count._all ?? 0;
  return doctors.map((d) => ({
    doctor: d,
    view: {
      id: d.id,
      fullName: d.fullName,
      specialty: d.specialty,
      department: d.department,
      onLeave: d.onLeave,
      sessions: d.sessions.map((s) => ({ start: clock(s.startMinute), end: clock(s.endMinute), slotMinutes: s.slotMinutes, room: s.room })),
      slots: slotTimes(d.sessions).length,
      booked: count(d.id, 'SCHEDULED'),
      walkIns: count(d.id, 'WALK_IN'),
    },
  }));
}

// ---- Messages to the patient -----------------------------------------------------------------
// Short and free of clinical detail: an SMS can be read by anyone holding the phone.

export type MessageTemplate = 'APPOINTMENT_BOOKED' | 'APPOINTMENT_MOVED' | 'APPOINTMENT_CANCELLED' | 'APPOINTMENT_REMINDER';

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function appointmentMessage(
  template: MessageTemplate,
  a: { hospitalName: string; firstName: string; doctorName: string; date: string; time: string | null; tokenNumber: number; videoLink: string | null },
) {
  const when = `${shortDate(a.date)}${a.time ? ` at ${a.time}` : ''}`;
  const video = a.videoLink ? ` Join the video call: ${a.videoLink}` : '';
  switch (template) {
    case 'APPOINTMENT_BOOKED':
      return `${a.hospitalName}: Dear ${a.firstName}, your appointment with ${a.doctorName} is on ${when}. Token ${a.tokenNumber}.${video}`;
    case 'APPOINTMENT_MOVED':
      return `${a.hospitalName}: Dear ${a.firstName}, your appointment with ${a.doctorName} has moved to ${when}. Token ${a.tokenNumber}.${video}`;
    case 'APPOINTMENT_CANCELLED':
      return `${a.hospitalName}: Dear ${a.firstName}, your appointment with ${a.doctorName} on ${when} is cancelled. Call us to book again.`;
    case 'APPOINTMENT_REMINDER':
      return `${a.hospitalName}: Reminder, ${a.firstName}: your appointment with ${a.doctorName} is on ${when}. Token ${a.tokenNumber}.${video}`;
  }
}

async function queueAppointmentMessage(ctx: AuthedContext, template: MessageTemplate, row: Appointment, tx: Db) {
  const [patient, doctors, hospital] = await Promise.all([
    patientsService.brief(ctx, row.patientId, tx),
    staffService.names(ctx, [row.doctorId]),
    settingsService.getHospitalSummary(ctx.user.hospitalId),
  ]);
  if (!patient.phone || patient.deceasedAt) return null;
  const body = appointmentMessage(template, {
    hospitalName: hospital.name,
    firstName: patient.firstName,
    doctorName: doctors.get(row.doctorId) ?? 'the doctor',
    date: isoDate(row.date),
    time: row.startAt ? localParts(hospital.timezone, row.startAt).time : null,
    tokenNumber: row.tokenNumber,
    videoLink: row.mode === 'TELECONSULT' ? row.videoLink : null,
  });
  return outboundService.queue(
    ctx,
    { channel: 'SMS', recipient: patient.phone, template, body, patientId: row.patientId, entityType: 'appointment', entityId: row.id },
    tx,
  );
}

// A room on the public Jitsi server when VIDEO_PROVIDER=jitsi; otherwise staff paste a link.
export function makeVideoLink() {
  if (env.VIDEO_PROVIDER !== 'jitsi') return null;
  return `https://meet.jit.si/hms-${randomBytes(9).toString('base64url')}`;
}

// "Ramesh K.": enough for a waiting patient to know it is them, not enough to identify them.
export function displayName(firstName: string | null | undefined, lastName: string | null | undefined) {
  const first = (firstName ?? '').trim();
  const initial = (lastName ?? '').trim().slice(0, 1).toUpperCase();
  return [first, initial ? `${initial}.` : ''].filter(Boolean).join(' ') || 'Patient';
}

// ---- Service ---------------------------------------------------------------------------------

export const appointmentsService = {
  // Doctors working that day, their sessions and how full they are.
  async doctors(ctx: AuthedContext, date: string, departmentId?: string) {
    return (await doctorDays(ctx, date, { departmentId })).map((d) => d.view);
  },

  async slots(ctx: AuthedContext, doctorId: string, date: string) {
    const [day] = await doctorDays(ctx, date, { doctorId });
    if (!day) throw notFound('Doctor');
    const timezone = await timezoneOf(ctx);
    const taken = await repo.takenStarts(doctorId, date, null);
    const now = Date.now();
    return {
      doctor: day.view,
      date,
      slots: slotTimes(day.doctor.sessions).map((s) => {
        const startAt = zonedTime(timezone, date, s.time);
        const isTaken = taken.has(startAt.getTime());
        return { time: s.time, startAt, room: s.room, taken: isTaken, available: !day.doctor.onLeave && !isTaken && startAt.getTime() > now };
      }),
    };
  },

  async book(ctx: AuthedContext, input: CreateAppointmentInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    const timezone = await timezoneOf(ctx);
    if (input.kind === 'WALK_IN' && input.date !== todayIn(timezone)) throw businessRule('WALK_IN_TODAY_ONLY', 'Walk-ins join today\'s queue. To come another day, book a time.');
    if (input.date < todayIn(timezone)) throw businessRule('SLOT_IN_PAST', 'That day has passed.');

    const row = await prisma.$transaction(async (tx) => {
      await repo.lockDoctorDay(input.doctorId, input.date, tx);
      const doctor = await doctorOrThrow(ctx, input.doctorId, input.date, tx);
      if (input.kind === 'WALK_IN' && doctor.onLeave) throw businessRule('DOCTOR_ON_LEAVE', `${doctor.fullName} is on leave today.`);
      const slot = input.kind === 'SCHEDULED' ? await claimSlot(ctx, doctor, input.date, input.time!, timezone, null, tx) : null;
      const open = await repo.findOpenFor(patient.id, doctor.id, input.date, null, tx);
      if (open) throw businessRule('ALREADY_BOOKED', `${patient.fullName} already has token ${open.tokenNumber} with ${doctor.fullName} that day.`);
      const tokenNumber = await repo.nextToken(doctor.id, input.date, tx);
      const now = new Date();
      const created = await repo.create(
        {
          ...scope(ctx),
          ...stamp(ctx),
          patientId: patient.id,
          doctorId: doctor.id,
          date: toDate(input.date),
          startAt: slot?.startAt ?? null,
          slotMinutes: slot?.slotMinutes ?? null,
          room: slot?.room ?? doctor.sessions[0]?.room ?? null,
          kind: input.kind,
          visitType: input.visitType,
          tokenNumber,
          // A walk-in is here already: straight into the queue.
          status: input.kind === 'WALK_IN' ? 'CHECKED_IN' : 'BOOKED',
          checkedInAt: input.kind === 'WALK_IN' ? now : null,
          reason: input.reason,
          note: input.note,
          channel: input.kind === 'WALK_IN' ? 'WALK_IN' : (input.channel ?? 'FRONT_DESK'),
          mode: input.mode,
          videoLink: input.mode === 'TELECONSULT' ? (input.videoLink ?? makeVideoLink()) : null,
        },
        tx,
      );
      // A walk-in is standing at the desk: no confirmation needed.
      if (input.kind === 'SCHEDULED' && input.notifyPatient) await queueAppointmentMessage(ctx, 'APPOINTMENT_BOOKED', created, tx);
      await auditService.record(
        ctx,
        {
          action: 'create',
          entity: 'appointment',
          entityId: created.id,
          patientId: patient.id,
          summary:
            input.kind === 'WALK_IN'
              ? `Added ${patient.fullName} (${patient.mrn}) as walk-in, token ${tokenNumber}, for ${doctor.fullName}`
              : `Booked ${patient.fullName} (${patient.mrn}) with ${doctor.fullName} on ${input.date} at ${input.time}, token ${tokenNumber}`,
        },
        tx,
      );
      return created;
    });
    return present(ctx, row);
  },

  async list(ctx: AuthedContext, query: ListAppointmentsQuery) {
    const { rows, total } = await repo.list(ctx.user.branchId, query);
    const l = await lookups(ctx, rows);
    if (query.patientId) {
      const patient = l.patients.get(query.patientId) ?? (await patientsService.briefs(ctx, [query.patientId])).get(query.patientId);
      await auditService.record(ctx, {
        action: 'read',
        entity: 'appointment',
        entityId: query.patientId,
        patientId: query.patientId,
        summary: `Viewed appointments of ${patient ? `${patient.fullName} (${patient.mrn})` : 'a patient'}`,
      });
    }
    return toPage(rows.map((r) => toAppointment(r, l)), total, query);
  },

  async get(ctx: AuthedContext, id: string) {
    const row = await appointmentOrThrow(ctx, id);
    const result = await present(ctx, row);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'appointment',
      entityId: id,
      patientId: row.patientId,
      summary: `Viewed the appointment of ${result.patient.fullName} (${result.patient.mrn}) on ${result.date}`,
    });
    return result;
  },

  // For the patient portal (read-only; the portal module audits the read): from 90 days ago on.
  async portalView(ctx: AuthedContext, patientId: string) {
    const timezone = await timezoneOf(ctx);
    const from = new Date(`${todayIn(timezone)}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - 90);
    const rows = await repo.recentFor(ctx.user.branchId, patientId, isoDate(from));
    const doctors = await staffService.names(ctx, rows.map((r) => r.doctorId));
    return rows.map((a) => ({
      date: isoDate(a.date),
      time: a.startAt ? localParts(timezone, a.startAt).time : null,
      doctorName: doctors.get(a.doctorId) ?? null,
      tokenNumber: a.tokenNumber,
      status: a.status,
    }));
  },

  // For the front desk enquiry: a patient's appointments today (the caller audits the read).
  async todayFor(ctx: AuthedContext, patientId: string, today: string) {
    const rows = (await repo.recentFor(ctx.user.branchId, patientId, today, 10)).filter((r) => isoDate(r.date) === today);
    const timezone = await timezoneOf(ctx);
    const doctors = await staffService.names(ctx, rows.map((r) => r.doctorId));
    return rows.map((a) => ({
      id: a.id,
      doctorName: doctors.get(a.doctorId) ?? null,
      time: a.startAt ? localParts(timezone, a.startAt).time : null,
      room: a.room,
      tokenNumber: a.tokenNumber,
      status: a.status,
    }));
  },

  // For OPD, inside its transaction. Starting a visit calls a checked-in patient in.
  async beginConsultation(ctx: AuthedContext, id: string, db: Db) {
    const row = await appointmentOrThrow(ctx, id, db);
    if (row.status === 'IN_CONSULTATION') return row;
    if (row.status !== 'CHECKED_IN') throw businessRule('APPOINTMENT_NOT_READY', 'Check the patient in before starting the consultation.');
    return repo.update(id, { status: 'IN_CONSULTATION', startedAt: new Date(), updatedBy: ctx.user.id }, db);
  },

  // Already completed from the queue is fine: the visit still has to be finished.
  async finishConsultation(ctx: AuthedContext, id: string, db: Db) {
    const row = await appointmentOrThrow(ctx, id, db);
    if (row.status === 'COMPLETED') return row;
    if (row.status !== 'IN_CONSULTATION') throw businessRule('INVALID_STATUS_CHANGE', 'This appointment is not with the doctor.');
    return repo.update(id, { status: 'COMPLETED', completedAt: new Date(), updatedBy: ctx.user.id }, db);
  },

  // Moves an appointment along: arrived, called in, done; or no-show, cancelled.
  async changeStatus(ctx: AuthedContext, id: string, input: ChangeStatusInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await appointmentOrThrow(ctx, id, tx);
      assertVersion('appointment', before, input.version);
      const needs = TRANSITIONS[before.status][input.status];
      if (!needs) {
        throw businessRule('INVALID_STATUS_CHANGE', `An appointment that is ${STATUS_WORDS[before.status]} cannot be ${STATUS_WORDS[input.status]}.`);
      }
      if (!ctx.user.permissions.has(needs)) {
        throw forbidden(needs === 'appointments.consult' ? 'Only the doctor (or someone allowed to run consultations) can do this.' : 'You cannot change bookings.');
      }
      if (input.status === 'NO_SHOW' && before.startAt && before.startAt.getTime() > Date.now()) {
        throw businessRule('TOO_EARLY_FOR_NO_SHOW', 'The appointment time has not come yet.');
      }
      const now = new Date();
      const after = await repo.update(
        id,
        {
          status: input.status,
          ...(input.status === 'CHECKED_IN' ? { checkedInAt: now } : {}),
          ...(input.status === 'IN_CONSULTATION' ? { startedAt: now } : {}),
          ...(input.status === 'COMPLETED' ? { completedAt: now } : {}),
          ...(input.status === 'CANCELLED' ? { cancelledAt: now, cancelReason: input.reason } : {}),
          updatedBy: ctx.user.id,
        },
        tx,
        input.version,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'appointment',
          entityId: id,
          patientId: before.patientId,
          summary: `Appointment token ${before.tokenNumber} on ${isoDate(before.date)} ${STATUS_WORDS[input.status]}${input.reason ? `: ${input.reason}` : ''}`,
          changes: { status: { from: before.status, to: input.status } },
        },
        tx,
      );
      if (input.status === 'CANCELLED' && before.status === 'BOOKED') await queueAppointmentMessage(ctx, 'APPOINTMENT_CANCELLED', before, tx);
      return after;
    });
    return present(ctx, row);
  },

  // A booked visit moves to another slot, or another doctor. A new doctor or day gives a new token.
  async reschedule(ctx: AuthedContext, id: string, input: RescheduleInput) {
    const timezone = await timezoneOf(ctx);
    const row = await prisma.$transaction(async (tx) => {
      const before = await appointmentOrThrow(ctx, id, tx);
      assertVersion('appointment', before, input.version);
      if (before.status !== 'BOOKED') throw businessRule('INVALID_STATUS_CHANGE', 'Only an appointment the patient has not arrived for can be moved.');
      const doctorId = input.doctorId ?? before.doctorId;
      await repo.lockDoctorDay(doctorId, input.date, tx);
      const doctor = await doctorOrThrow(ctx, doctorId, input.date, tx);
      const slot = await claimSlot(ctx, doctor, input.date, input.time, timezone, before.id, tx);
      const sameDay = doctorId === before.doctorId && input.date === isoDate(before.date);
      if (!sameDay && (await repo.findOpenFor(before.patientId, doctorId, input.date, before.id, tx))) {
        throw businessRule('ALREADY_BOOKED', `The patient already has an appointment with ${doctor.fullName} that day.`);
      }
      const tokenNumber = sameDay ? before.tokenNumber : await repo.nextToken(doctorId, input.date, tx);
      const after = await repo.update(
        id,
        { doctorId, date: toDate(input.date), startAt: slot.startAt, slotMinutes: slot.slotMinutes, room: slot.room, tokenNumber, updatedBy: ctx.user.id },
        tx,
        input.version,
      );
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'appointment',
          entityId: id,
          patientId: before.patientId,
          summary: `Moved appointment to ${input.date} at ${input.time} with ${doctor.fullName}`,
          changes: {
            startAt: { from: before.startAt?.toISOString() ?? null, to: slot.startAt.toISOString() },
            ...(doctorId !== before.doctorId ? { doctorId: { from: before.doctorId, to: doctorId } } : {}),
          },
        },
        tx,
      );
      if (input.notifyPatient) await queueAppointmentMessage(ctx, 'APPOINTMENT_MOVED', after, tx);
      return after;
    });
    return present(ctx, row);
  },

  // "Call next": the patient with the lowest token who has checked in goes in to the doctor.
  // Anyone still with the doctor is finished first by OPD, so this refuses while one is inside.
  async callNext(ctx: AuthedContext, doctorId: string) {
    const date = todayIn(await timezoneOf(ctx));
    const row = await prisma.$transaction(async (tx) => {
      await repo.lockDoctorDay(doctorId, date, tx);
      const inside = await repo.firstWithStatus(ctx.user.branchId, doctorId, date, 'IN_CONSULTATION', tx);
      if (inside) throw businessRule('DOCTOR_BUSY', `Token ${inside.tokenNumber} is still with the doctor. Finish that consultation first.`);
      const next = await repo.firstWithStatus(ctx.user.branchId, doctorId, date, 'CHECKED_IN', tx);
      if (!next) throw businessRule('QUEUE_EMPTY', 'Nobody is waiting. Check patients in as they arrive.');
      const after = await repo.update(next.id, { status: 'IN_CONSULTATION', startedAt: new Date(), updatedBy: ctx.user.id }, tx, next.version);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'appointment',
          entityId: next.id,
          patientId: next.patientId,
          summary: `Called token ${next.tokenNumber} in`,
          changes: { status: { from: 'CHECKED_IN', to: 'IN_CONSULTATION' } },
        },
        tx,
      );
      return after;
    });
    return present(ctx, row);
  },

  // A manual reminder from the desk (an automatic day-before run comes with background jobs).
  async remind(ctx: AuthedContext, id: string) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await appointmentOrThrow(ctx, id, tx);
      if (before.status !== 'BOOKED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a booked appointment can be reminded.');
      const messageId = await queueAppointmentMessage(ctx, 'APPOINTMENT_REMINDER', before, tx);
      if (!messageId) throw businessRule('NO_PHONE', 'The patient has no phone number on record.');
      const after = await repo.update(id, { remindedAt: new Date(), updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'appointment', entityId: id, patientId: before.patientId, summary: `Sent a reminder for token ${before.tokenNumber}` }, tx);
      return after;
    });
    return present(ctx, row);
  },

  async setVideoLink(ctx: AuthedContext, id: string, input: VideoLinkInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await appointmentOrThrow(ctx, id, tx);
      assertVersion('appointment', before, input.version);
      if (before.mode !== 'TELECONSULT') throw businessRule('NOT_TELECONSULT', 'Only a teleconsultation has a video link.');
      if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(before.status)) throw businessRule('INVALID_STATUS_CHANGE', 'This appointment is over.');
      const after = await repo.update(id, { videoLink: input.videoLink ?? makeVideoLink(), updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'appointment', entityId: id, patientId: before.patientId, summary: 'Changed the video link', changes: { videoLink: { from: before.videoLink, to: after.videoLink } } }, tx);
      return after;
    });
    return present(ctx, row);
  },

  // The waiting-room screen: per doctor today, the token inside and the next few waiting.
  // Names are first name and last initial only; nothing else about the patient is shown.
  async queueBoard(ctx: AuthedContext, filter: { doctorId?: string; departmentId?: string }) {
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const date = todayIn(hospital.timezone);
    const doctors = await staffService.doctorsOn(ctx, date, filter);
    const rows = await repo.queueFor(ctx.user.branchId, date, doctors.map((d) => d.id));
    const patients = await patientsService.briefs(ctx, rows.map((r) => r.patientId));
    const name = (patientId: string) => {
      const p = patients.get(patientId) as { firstName?: string; lastName?: string | null } | undefined;
      return displayName(p?.firstName, p?.lastName);
    };
    const board = doctors
      .filter((d) => !d.onLeave)
      .map((d) => {
        const mine = rows.filter((r) => r.doctorId === d.id);
        const inside = mine.find((r) => r.status === 'IN_CONSULTATION') ?? null;
        const waiting = mine.filter((r) => r.status === 'CHECKED_IN');
        return {
          doctor: { id: d.id, name: d.fullName, specialty: d.specialty, department: d.department?.name ?? null },
          room: inside?.room ?? d.sessions[0]?.room ?? null,
          now: inside ? { tokenNumber: inside.tokenNumber, name: name(inside.patientId), since: inside.startedAt } : null,
          next: waiting.slice(0, 3).map((r) => ({ tokenNumber: r.tokenNumber, name: name(r.patientId) })),
          waiting: waiting.length,
        };
      });
    // Not audited per refresh (every 10 s): it shows what the waiting room already sees on the wall.
    return { hospitalName: hospital.name, date, updatedAt: new Date(), doctors: board };
  },
};
