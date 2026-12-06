import { auditService } from '../../audit/index.ts';
import { businessRule, conflict, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { OtTheatre } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { CHECKLIST, CHECKLIST_PHASES, phaseComplete, phaseOf, type ChecklistState } from './checklist.ts';
import { otRepository as repo, type SurgeryRow } from './ot.repository.ts';
import type { CreateSurgeryInput, ListSurgeriesQuery, NotesInput, RescheduleInput, StatusInput, TheatreInput, UpdateTheatreInput } from './ot.schemas.ts';

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const MINUTE = 60_000;

type PatientRef = { id: string; mrn: string; fullName: string };

function toTheatre(t: OtTheatre) {
  return { id: t.id, code: t.code, name: t.name, isActive: t.isActive, version: t.version };
}

const checklistOf = (s: SurgeryRow) => (s.checklist ?? {}) as ChecklistState;

function checklistView(state: ChecklistState) {
  return CHECKLIST_PHASES.map((phase) => ({
    phase,
    label: CHECKLIST[phase].label,
    complete: phaseComplete(state, phase),
    items: Object.entries(CHECKLIST[phase].items).map(([key, label]) => ({
      key,
      label,
      done: state[key]?.done === true,
      byName: state[key]?.done ? state[key].byName : null,
      at: state[key]?.done ? state[key].at : null,
    })),
  }));
}

function toSurgery(
  s: SurgeryRow,
  refs: { patients: Map<string, PatientRef>; staff: Map<string, string>; theatres: Map<string, OtTheatre>; users: Map<string, string> },
) {
  const state = checklistOf(s);
  const theatre = refs.theatres.get(s.theatreId);
  return {
    id: s.id,
    surgeryNumber: s.surgeryNumber,
    patient: refs.patients.get(s.patientId) ?? { id: s.patientId, mrn: '', fullName: 'Unknown patient' },
    admissionId: s.admissionId,
    theatre: { id: s.theatreId, code: theatre?.code ?? '', name: theatre?.name ?? 'Theatre' },
    surgeon: { id: s.surgeonId, name: refs.staff.get(s.surgeonId) ?? 'Surgeon' },
    anaesthetist: s.anaesthetistId ? { id: s.anaesthetistId, name: refs.staff.get(s.anaesthetistId) ?? 'Anaesthetist' } : null,
    procedureName: s.procedureName,
    anaesthesiaType: s.anaesthesiaType,
    priority: s.priority,
    plannedStart: s.plannedStart.toISOString(),
    plannedEnd: new Date(s.plannedStart.getTime() + s.plannedMinutes * MINUTE).toISOString(),
    plannedMinutes: s.plannedMinutes,
    status: s.status,
    startedAt: s.startedAt?.toISOString() ?? null,
    completedAt: s.completedAt?.toISOString() ?? null,
    cancelledAt: s.cancelledAt?.toISOString() ?? null,
    cancelReason: s.cancelReason,
    checklist: checklistView(state),
    notes: {
      findings: s.findings,
      procedureDone: s.procedureDone,
      implants: s.implants,
      bloodLossMl: s.bloodLossMl,
      complications: s.complications,
      asaGrade: s.asaGrade,
      airway: s.airway,
      anaesthesiaDrugs: s.anaesthesiaDrugs,
      anaesthesiaStart: s.anaesthesiaStart?.toISOString() ?? null,
      anaesthesiaEnd: s.anaesthesiaEnd?.toISOString() ?? null,
      writtenByName: s.notesBy ? (refs.users.get(s.notesBy) ?? null) : null,
    },
    addenda: s.addenda.map((a) => ({ id: a.id, note: a.note, authorName: refs.users.get(a.authorId) ?? null, createdAt: a.createdAt.toISOString() })),
    version: s.version,
  };
}

async function present(ctx: AuthedContext, rows: SurgeryRow[]) {
  const staffIds = rows.flatMap((r) => [r.surgeonId, r.anaesthetistId]).filter((id): id is string => !!id);
  const userIds = rows.flatMap((r) => [r.notesBy, ...r.addenda.map((a) => a.authorId)]).filter((id): id is string => !!id);
  const [patients, staff, theatres, users] = await Promise.all([
    patientsService.briefs(ctx, rows.map((r) => r.patientId)),
    staffService.names(ctx, staffIds),
    repo.listTheatres(ctx.user.branchId, true).then((ts) => new Map(ts.map((t) => [t.id, t]))),
    userIds.length ? usersService.names(ctx, userIds) : Promise.resolve(new Map<string, string>()),
  ]);
  return rows.map((r) => toSurgery(r, { patients: patients as Map<string, PatientRef>, staff, theatres, users }));
}

async function one(ctx: AuthedContext, row: SurgeryRow) {
  return (await present(ctx, [row]))[0]!;
}

async function surgeryOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const s = await repo.findSurgery(ctx.user.branchId, id, db);
  if (!s) throw notFound('Surgery');
  return s;
}

function busyMessage(clash: { surgeryNumber: string; plannedStart: Date; plannedMinutes: number }) {
  return `The theatre is booked for ${clash.surgeryNumber} at that time. Choose another time or theatre.`;
}

export const otService = {
  // ---- Theatres --------------------------------------------------------------------------------

  async listTheatres(ctx: AuthedContext, includeInactive: boolean) {
    return (await repo.listTheatres(ctx.user.branchId, includeInactive)).map(toTheatre);
  },

  async createTheatre(ctx: AuthedContext, input: TheatreInput) {
    const row = await prisma.$transaction(async (tx) => {
      if (await repo.findTheatreByCode(ctx.user.branchId, input.code, tx)) throw conflict(`A theatre with code ${input.code} already exists.`);
      const created = await repo.createTheatre({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'ot_theatre', entityId: created.id, summary: `Added theatre ${input.code} ${input.name}` }, tx);
      return created;
    });
    return toTheatre(row);
  },

  async updateTheatre(ctx: AuthedContext, id: string, input: UpdateTheatreInput) {
    const { version, ...changes } = input;
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findTheatre(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Theatre');
      assertVersion('theatre', before, version);
      if (changes.code && changes.code !== before.code && (await repo.findTheatreByCode(ctx.user.branchId, changes.code, tx))) {
        throw conflict(`A theatre with code ${changes.code} already exists.`);
      }
      const after = await repo.updateTheatre(id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'ot_theatre', entityId: id, summary: `Updated theatre ${after.code}` }, tx);
      return after;
    });
    return toTheatre(row);
  },

  // ---- Schedule --------------------------------------------------------------------------------

  // One day across theatres. Holds patient names, so the read is audited (without a patient).
  async schedule(ctx: AuthedContext, date?: string) {
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const day = date ?? todayIn(hospital.timezone);
    const { start, end } = dayRangeIn(hospital.timezone, day);
    const [theatres, rows] = await Promise.all([repo.listTheatres(ctx.user.branchId, false), repo.listBetween(ctx.user.branchId, start, end)]);
    await auditService.record(ctx, { action: 'read', entity: 'ot_schedule', entityId: ctx.user.branchId, summary: `Viewed the OT schedule for ${day} (${rows.length} bookings)` });
    return { date: day, timezone: hospital.timezone, theatres: theatres.map(toTheatre), surgeries: await present(ctx, rows) };
  },

  async list(ctx: AuthedContext, query: ListSurgeriesQuery) {
    const matches = query.search ? await patientsService.search(ctx, { search: query.search, page: 1, pageSize: 50, sort: undefined }) : null;
    const { rows, total } = await repo.list(ctx.user.branchId, query, matches ? matches.data.map((p) => p.id) : null);
    if (query.patientId) {
      await auditService.record(ctx, { action: 'read', entity: 'ot_surgery', entityId: query.patientId, patientId: query.patientId, summary: 'Viewed surgeries of a patient' });
    }
    return toPage(await present(ctx, rows), total, query);
  },

  async get(ctx: AuthedContext, id: string) {
    const s = await surgeryOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'ot_surgery', entityId: id, patientId: s.patientId, summary: `Viewed surgery ${s.surgeryNumber}` });
    return one(ctx, s);
  },

  // ---- Booking ---------------------------------------------------------------------------------

  async book(ctx: AuthedContext, input: CreateSurgeryInput) {
    const patient = await patientsService.brief(ctx, input.patientId);
    if (patient.deceasedAt) throw businessRule('PATIENT_DECEASED', 'This patient has died.');
    if (input.priority === 'ELECTIVE' && input.plannedStart.getTime() < Date.now() - 15 * MINUTE) {
      throw businessRule('PAST_TIME', 'An elective surgery cannot be booked in the past.');
    }
    if (input.anaesthetistId && input.anaesthetistId === input.surgeonId) throw businessRule('SAME_PERSON', 'The surgeon and anaesthetist must be different people.');
    const row = await prisma.$transaction(async (tx) => {
      const theatre = await repo.findTheatre(ctx.user.branchId, input.theatreId, tx);
      if (!theatre || !theatre.isActive) throw businessRule('THEATRE_INACTIVE', 'Choose an active theatre.');
      // A booking for an admitted patient is tied to the admission; the API fills it in.
      const admissionId = input.admissionId ?? (await ipdService.openAdmissionId(ctx, patient.id, tx));
      await repo.lockTheatre(theatre.id, tx);
      const end = new Date(input.plannedStart.getTime() + input.plannedMinutes * MINUTE);
      const [clash] = await repo.overlapping(ctx.user.branchId, theatre.id, input.plannedStart, end, null, tx);
      if (clash) throw businessRule('THEATRE_BUSY', busyMessage(clash), { surgeryNumber: clash.surgeryNumber });
      const surgeryNumber = await settingsService.nextId(ctx, 'surgery', tx);
      const created = await repo.createSurgery(
        { hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), ...input, admissionId, surgeryNumber, checklist: {} },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'ot_surgery', entityId: created.id, patientId: patient.id, summary: `Booked ${surgeryNumber}: ${input.procedureName} for ${patient.fullName} (${patient.mrn}) in ${theatre.code}` },
        tx,
      );
      return created;
    });
    return one(ctx, row);
  },

  async reschedule(ctx: AuthedContext, id: string, input: RescheduleInput) {
    const { version, ...changes } = input;
    if (changes.anaesthetistId && changes.anaesthetistId === changes.surgeonId) throw businessRule('SAME_PERSON', 'The surgeon and anaesthetist must be different people.');
    const row = await prisma.$transaction(async (tx) => {
      const before = await surgeryOrThrow(ctx, id, tx);
      assertVersion('surgery', before, version);
      if (before.status !== 'SCHEDULED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a surgery not yet started can be moved.');
      const theatre = await repo.findTheatre(ctx.user.branchId, changes.theatreId, tx);
      if (!theatre || !theatre.isActive) throw businessRule('THEATRE_INACTIVE', 'Choose an active theatre.');
      await repo.lockTheatre(theatre.id, tx);
      const end = new Date(changes.plannedStart.getTime() + changes.plannedMinutes * MINUTE);
      const [clash] = await repo.overlapping(ctx.user.branchId, theatre.id, changes.plannedStart, end, id, tx);
      if (clash) throw businessRule('THEATRE_BUSY', busyMessage(clash), { surgeryNumber: clash.surgeryNumber });
      const after = await repo.updateSurgery(id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ot_surgery',
          entityId: id,
          patientId: before.patientId,
          summary: `Moved ${before.surgeryNumber} to ${theatre.code} at ${changes.plannedStart.toISOString()}`,
          changes: { plannedStart: { from: before.plannedStart.toISOString(), to: changes.plannedStart.toISOString() }, theatreId: { from: before.theatreId, to: changes.theatreId } },
        },
        tx,
      );
      return after;
    });
    return one(ctx, row);
  },

  // ---- WHO checklist ---------------------------------------------------------------------------

  async tickChecklist(ctx: AuthedContext, id: string, input: { version: number; item: string; done: boolean }) {
    const phase = phaseOf(input.item);
    if (!phase) throw businessRule('UNKNOWN_ITEM', 'Unknown checklist item.');
    const row = await prisma.$transaction(async (tx) => {
      const before = await surgeryOrThrow(ctx, id, tx);
      assertVersion('surgery', before, input.version);
      if (before.status === 'COMPLETED' || before.status === 'CANCELLED') throw businessRule('SURGERY_CLOSED', 'The checklist of a finished or cancelled surgery cannot change.');
      // Time out happens after sign in; sign out only once the surgery is under way.
      const state = checklistOf(before);
      if (input.done && phase === 'TIME_OUT' && !phaseComplete(state, 'SIGN_IN')) throw businessRule('CHECKLIST_ORDER', 'Complete the sign in first.');
      if (input.done && phase === 'SIGN_OUT' && before.status !== 'IN_PROGRESS') throw businessRule('CHECKLIST_ORDER', 'Sign out is done at the end of the surgery, once it has started.');
      const next: ChecklistState = { ...state };
      if (input.done) next[input.item] = { done: true, by: ctx.user.id, byName: ctx.user.name, at: new Date().toISOString() };
      else delete next[input.item];
      const after = await repo.updateSurgery(id, { checklist: next, updatedBy: ctx.user.id }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'ot_surgery', entityId: id, patientId: before.patientId, summary: `${input.done ? 'Ticked' : 'Unticked'} "${CHECKLIST[phase].items[input.item as never]}" on ${before.surgeryNumber}` },
        tx,
      );
      return after;
    });
    return one(ctx, row);
  },

  // ---- Status ----------------------------------------------------------------------------------

  async setStatus(ctx: AuthedContext, id: string, input: StatusInput) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await surgeryOrThrow(ctx, id, tx);
      assertVersion('surgery', before, input.version);
      const state = checklistOf(before);
      const now = new Date();
      let data: Record<string, unknown>;
      if (input.status === 'IN_PROGRESS') {
        if (before.status !== 'SCHEDULED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a scheduled surgery can start.');
        if (!phaseComplete(state, 'SIGN_IN') || !phaseComplete(state, 'TIME_OUT')) {
          throw businessRule('CHECKLIST_INCOMPLETE', 'Complete the sign in and time out of the safety checklist before starting.');
        }
        data = { status: 'IN_PROGRESS', startedAt: now };
      } else if (input.status === 'COMPLETED') {
        if (before.status !== 'IN_PROGRESS') throw businessRule('INVALID_STATUS_CHANGE', 'Only a surgery in progress can be completed.');
        if (!phaseComplete(state, 'SIGN_OUT')) throw businessRule('CHECKLIST_INCOMPLETE', 'Complete the sign out of the safety checklist first.');
        if (!before.procedureDone) throw businessRule('NOTES_MISSING', 'Write the operative note (procedure done) before completing.');
        data = { status: 'COMPLETED', completedAt: now };
      } else {
        if (before.status !== 'SCHEDULED') throw businessRule('INVALID_STATUS_CHANGE', 'Only a surgery not yet started can be cancelled.');
        data = { status: 'CANCELLED', cancelledAt: now, cancelReason: input.reason };
      }
      const after = await repo.updateSurgery(id, { ...data, updatedBy: ctx.user.id }, input.version, tx);
      const words = { IN_PROGRESS: 'Started', COMPLETED: 'Completed', CANCELLED: 'Cancelled' }[input.status];
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'ot_surgery',
          entityId: id,
          patientId: before.patientId,
          summary: `${words} surgery ${before.surgeryNumber}${input.status === 'CANCELLED' ? `: ${input.reason}` : ''}`,
          changes: { status: { from: before.status, to: input.status } },
        },
        tx,
      );
      return after;
    });
    return one(ctx, row);
  },

  // ---- Notes -----------------------------------------------------------------------------------

  // The operative note and anaesthesia record, editable until the surgery is completed.
  async saveNotes(ctx: AuthedContext, id: string, input: NotesInput) {
    const { version, ...notes } = input;
    const row = await prisma.$transaction(async (tx) => {
      const before = await surgeryOrThrow(ctx, id, tx);
      assertVersion('surgery', before, version);
      if (before.status === 'COMPLETED') throw businessRule('NOTES_LOCKED', 'The surgery is completed. Add an addendum instead.');
      if (before.status === 'CANCELLED') throw businessRule('SURGERY_CLOSED', 'This surgery was cancelled.');
      const after = await repo.updateSurgery(id, { ...notes, notesBy: ctx.user.id, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'ot_surgery', entityId: id, patientId: before.patientId, summary: `Saved operative and anaesthesia notes of ${before.surgeryNumber}` }, tx);
      return after;
    });
    return one(ctx, row);
  },

  async addAddendum(ctx: AuthedContext, id: string, note: string) {
    const row = await prisma.$transaction(async (tx) => {
      const s = await surgeryOrThrow(ctx, id, tx);
      if (s.status !== 'COMPLETED') throw businessRule('NOT_COMPLETED', 'Edit the operative note directly until the surgery is completed.');
      const created = await repo.addAddendum({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, ...stamp(ctx), surgeryId: id, note, authorId: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'ot_addendum', entityId: created.id, patientId: s.patientId, summary: `Added an addendum to ${s.surgeryNumber}` }, tx);
      return surgeryOrThrow(ctx, id, tx);
    });
    return one(ctx, row);
  },
};
