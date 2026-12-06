import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { dayRangeIn, todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { NursingHandover, NursingIoEntry } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { bedsService } from '../beds/index.ts';
import { ipdService } from '../ipd/index.ts';
import { patientsService } from '../patients/index.ts';
import { settingsService } from '../settings/index.ts';
import { nursingRepository as repo } from './nursing.repository.ts';
import {
  INTAKE_ROUTES,
  OUTPUT_ROUTES,
  type CreateHandoverInput,
  type CreateIoEntryInput,
  type IoRoute,
  type ListHandoversQuery,
  type UpdateHandoverInput,
} from './nursing.schemas.ts';
import { SHIFT_LABELS, addDays, currentShift, isLaterShift } from './shifts.ts';

// Who can take over a handover: anyone in the branch who can manage handovers.
const RECEIVER_PERMISSION = 'nursing.handover.manage';
// A handover may be written for the running shift or one of the shifts of the last two days.
const HANDOVER_BACK_DAYS = 2;
// Chart times: up to 15 minutes ahead (clock drift), at most 48 hours back.
const IO_AHEAD_MS = 15 * 60_000;
const IO_BACK_MS = 48 * 3_600_000;

const SBAR_FIELDS = ['situation', 'background', 'assessment', 'recommendation', 'receivedById'] as const;
const ROUTE_WORDS: Record<IoRoute, string> = { ORAL: 'oral', IV: 'IV', TUBE: 'tube', URINE: 'urine', DRAIN: 'drain', VOMIT: 'vomit', STOOL: 'stool' };

const dateOnly = (day: string) => new Date(`${day}T00:00:00Z`);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

function toHandover(h: NursingHandover, names: Map<string, string>) {
  return {
    id: h.id,
    admissionId: h.admissionId,
    patientId: h.patientId,
    shift: h.shift,
    shiftLabel: SHIFT_LABELS[h.shift],
    shiftDate: dayOf(h.shiftDate),
    wardName: h.wardName,
    bedCode: h.bedCode,
    situation: h.situation,
    background: h.background,
    assessment: h.assessment,
    recommendation: h.recommendation,
    handedBy: { id: h.handedById, name: names.get(h.handedById) ?? 'Staff' },
    receivedBy: { id: h.receivedById, name: names.get(h.receivedById) ?? 'Staff' },
    // Every status has a word: WAITING reads "Waiting for acknowledgement".
    status: h.acknowledgedAt ? ('ACKNOWLEDGED' as const) : ('WAITING' as const),
    acknowledgedAt: h.acknowledgedAt?.toISOString() ?? null,
    createdAt: h.createdAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
    version: h.version,
  };
}

async function handoverNames(ctx: AuthedContext, rows: NursingHandover[]) {
  return usersService.names(ctx, rows.flatMap((h) => [h.handedById, h.receivedById]));
}

function toIoEntry(e: NursingIoEntry, names: Map<string, string>) {
  return {
    id: e.id,
    admissionId: e.admissionId,
    recordedAt: e.recordedAt.toISOString(),
    kind: e.kind,
    route: e.route,
    volumeMl: e.volumeMl,
    note: e.note,
    enteredInError: e.enteredInError,
    errorReason: e.errorReason,
    errorAt: e.errorAt?.toISOString() ?? null,
    recordedBy: e.createdBy ? (names.get(e.createdBy) ?? null) : null,
    createdAt: e.createdAt.toISOString(),
    version: e.version,
  };
}

// Totals of the valid entries, by route, and the balance (intake minus output).
export function ioTotals(entries: Pick<NursingIoEntry, 'kind' | 'route' | 'volumeMl' | 'enteredInError'>[]) {
  const intake = { ORAL: 0, IV: 0, TUBE: 0, total: 0 };
  const output = { URINE: 0, DRAIN: 0, VOMIT: 0, STOOL: 0, total: 0 };
  for (const e of entries) {
    if (e.enteredInError) continue;
    if (e.kind === 'INTAKE' && (INTAKE_ROUTES as readonly string[]).includes(e.route)) {
      intake[e.route as (typeof INTAKE_ROUTES)[number]] += e.volumeMl;
      intake.total += e.volumeMl;
    } else if (e.kind === 'OUTPUT' && (OUTPUT_ROUTES as readonly string[]).includes(e.route)) {
      output[e.route as (typeof OUTPUT_ROUTES)[number]] += e.volumeMl;
      output.total += e.volumeMl;
    }
  }
  return { intake, output, balanceMl: intake.total - output.total };
}

// The admission must exist; writing also needs it still open.
async function admissionFor(ctx: AuthedContext, admissionId: string, forWrite: boolean, db: Db = prisma) {
  const admission = await ipdService.admissionBrief(ctx, admissionId, db);
  if (forWrite && admission.status !== 'ADMITTED') throw businessRule('NOT_ADMITTED', 'This patient has been discharged. Nursing records are closed.');
  return admission;
}

async function handoverOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findHandover(ctx.user.branchId, id, db);
  if (!row) throw notFound('Handover');
  return row;
}

async function assertReceiver(ctx: AuthedContext, receivedById: string) {
  if (receivedById === ctx.user.id) throw businessRule('SELF_HANDOVER', 'Hand over to the nurse taking over, not to yourself.', [{ path: 'receivedById', message: 'Choose someone else' }]);
  const allowed = await usersService.idsWithPermission(ctx, ctx.user.branchId, RECEIVER_PERMISSION);
  if (!allowed.includes(receivedById)) {
    throw businessRule('RECEIVER_NOT_ALLOWED', 'This person cannot take a nursing handover. Choose a nurse on this branch.', [{ path: 'receivedById', message: 'Choose a nurse on this branch' }]);
  }
}

export const nursingService = {
  // ---- Handover ----------------------------------------------------------------------------------

  // Staff who can receive a handover (for the picker), without the user themself.
  async receivers(ctx: AuthedContext) {
    const ids = (await usersService.idsWithPermission(ctx, ctx.user.branchId, RECEIVER_PERMISSION)).filter((id) => id !== ctx.user.id);
    const names = await usersService.names(ctx, ids);
    return ids.map((id) => ({ id, name: names.get(id) ?? 'Staff' })).sort((a, b) => a.name.localeCompare(b.name));
  },

  // Patients lying in one ward now, each with their latest handover. Every patient shown is
  // audited as a read, as on the nurse task list.
  async wardHandovers(ctx: AuthedContext, wardId?: string) {
    const [{ timezone }, wards] = await Promise.all([settingsService.getHospitalSummary(ctx.user.hospitalId), bedsService.listWards(ctx)]);
    const active = wards.data.filter((w) => w.isActive);
    const ward = wardId ? wards.data.find((w) => w.id === wardId) : active[0];
    if (wardId && !ward) throw notFound('Ward');
    const running = currentShift(timezone);
    const base = {
      wards: active.map((w) => ({ id: w.id, name: w.name })),
      shift: running.shift,
      shiftLabel: SHIFT_LABELS[running.shift],
      shiftDate: running.date,
    };
    if (!ward) return { ...base, ward: null, patients: [] };

    const { data: beds } = await bedsService.listBeds(ctx, { wardId: ward.id });
    const occupied = beds.filter((b) => b.occupant);
    const latest = await repo.latestHandovers(ctx.user.branchId, occupied.map((b) => b.occupant!.admissionId));
    const byAdmission = new Map(latest.map((h) => [h.admissionId, h]));
    const names = await handoverNames(ctx, latest);

    await Promise.all(
      occupied.map((b) =>
        auditService.record(ctx, {
          action: 'read',
          entity: 'nursing_handover',
          entityId: b.occupant!.admissionId,
          patientId: b.occupant!.patientId,
          summary: `Viewed the ward handover list of ${ward.name}`,
        }),
      ),
    );

    return {
      ...base,
      ward: { id: ward.id, name: ward.name },
      patients: occupied.map((b) => {
        const last = byAdmission.get(b.occupant!.admissionId);
        return {
          admissionId: b.occupant!.admissionId,
          patient: { id: b.occupant!.patientId, mrn: b.occupant!.uhid, fullName: b.occupant!.patientName },
          bedCode: b.code,
          roomName: b.roomName,
          admittedAt: b.occupant!.admittedAt,
          lastHandover: last ? toHandover(last, names) : null,
          handedOverThisShift: !!last && last.shift === running.shift && dayOf(last.shiftDate) === running.date,
        };
      }),
    };
  },

  async listHandovers(ctx: AuthedContext, admissionId: string, query: ListHandoversQuery) {
    const admission = await admissionFor(ctx, admissionId, false);
    const { rows, total } = await repo.listHandovers(ctx.user.branchId, admissionId, query);
    const names = await handoverNames(ctx, rows);
    await auditService.record(ctx, {
      action: 'read',
      entity: 'nursing_handover',
      entityId: admissionId,
      patientId: admission.patientId,
      summary: `Viewed shift handovers of admission ${admission.admissionNumber}`,
    });
    return toPage(rows.map((r) => toHandover(r, names)), total, query);
  },

  async getHandover(ctx: AuthedContext, id: string) {
    const row = await handoverOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'nursing_handover', entityId: id, patientId: row.patientId, summary: `Viewed the ${SHIFT_LABELS[row.shift]} handover of ${dayOf(row.shiftDate)}` });
    return toHandover(row, await handoverNames(ctx, [row]));
  },

  // Handovers waiting for the current user to acknowledge.
  async pendingForMe(ctx: AuthedContext) {
    const rows = await repo.pendingFor(ctx.user.branchId, ctx.user.id);
    const [names, patients] = await Promise.all([handoverNames(ctx, rows), patientsService.briefs(ctx, rows.map((r) => r.patientId))]);
    await Promise.all(
      rows.map((r) => auditService.record(ctx, { action: 'read', entity: 'nursing_handover', entityId: r.id, patientId: r.patientId, summary: 'Viewed a handover waiting for acknowledgement' })),
    );
    return rows.map((r) => {
      const p = patients.get(r.patientId);
      return { ...toHandover(r, names), patient: { id: r.patientId, mrn: p?.mrn ?? '', fullName: p?.fullName ?? 'Unknown patient' } };
    });
  },

  // One handover per admission per shift, handed by the current user to the nurse taking over.
  async createHandover(ctx: AuthedContext, admissionId: string, input: CreateHandoverInput) {
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const running = currentShift(timezone);
    const shift = input.shift ?? running.shift;
    const shiftDate = input.shiftDate ?? (shift === running.shift ? running.date : todayIn(timezone));
    if (isLaterShift({ shift, date: shiftDate }, running)) throw businessRule('FUTURE_SHIFT', 'That shift has not started yet. Write the handover at the end of your shift.');
    if (shiftDate < addDays(running.date, -HANDOVER_BACK_DAYS)) throw businessRule('TOO_LATE', `Handovers can be written for the last ${HANDOVER_BACK_DAYS} days only. Write a nursing note instead.`);
    await assertReceiver(ctx, input.receivedById);

    const row = await prisma.$transaction(async (tx) => {
      await repo.lockAdmission(admissionId, tx);
      const admission = await admissionFor(ctx, admissionId, true, tx);
      const existing = await repo.findHandoverForShift(admissionId, dateOnly(shiftDate), shift, tx);
      if (existing) throw businessRule('HANDOVER_EXISTS', `A handover for the ${SHIFT_LABELS[shift]} shift is already written. Open it to edit it.`, { handoverId: existing.id });
      const created = await repo.createHandover(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          patientId: admission.patientId,
          admissionId,
          shift,
          shiftDate: dateOnly(shiftDate),
          wardName: admission.wardName,
          bedCode: admission.bedCode,
          situation: input.situation,
          background: input.background,
          assessment: input.assessment,
          recommendation: input.recommendation,
          handedById: ctx.user.id,
          receivedById: input.receivedById,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'nursing_handover', entityId: created.id, patientId: admission.patientId, summary: `Wrote the ${SHIFT_LABELS[shift]} handover of ${shiftDate} for admission ${admission.admissionNumber}` },
        tx,
      );
      return created;
    });
    return toHandover(row, await handoverNames(ctx, [row]));
  },

  // The nurse who wrote it can change it until it is acknowledged.
  async updateHandover(ctx: AuthedContext, id: string, input: UpdateHandoverInput) {
    const { version, ...changes } = input;
    if (changes.receivedById) await assertReceiver(ctx, changes.receivedById);
    const row = await prisma.$transaction(async (tx) => {
      const before = await handoverOrThrow(ctx, id, tx);
      assertVersion('handover', before, version);
      if (before.handedById !== ctx.user.id) throw forbidden('Only the nurse who wrote this handover can change it.');
      if (before.acknowledgedAt) throw businessRule('ALREADY_ACKNOWLEDGED', 'This handover has been acknowledged and can no longer be changed. Write a nursing note instead.');
      await admissionFor(ctx, before.admissionId, true, tx);
      const after = await repo.updateHandover(id, { ...changes, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'nursing_handover', entityId: id, patientId: before.patientId, summary: `Changed the ${SHIFT_LABELS[before.shift]} handover of ${dayOf(before.shiftDate)}`, changes: diffChanges(before, after, SBAR_FIELDS) },
        tx,
      );
      return after;
    });
    return toHandover(row, await handoverNames(ctx, [row]));
  },

  // Only the person it was handed to can acknowledge it, once.
  async acknowledge(ctx: AuthedContext, id: string, version: number) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await handoverOrThrow(ctx, id, tx);
      assertVersion('handover', before, version);
      if (before.receivedById !== ctx.user.id) throw forbidden('Only the nurse this handover was given to can acknowledge it.');
      if (before.acknowledgedAt) throw businessRule('ALREADY_ACKNOWLEDGED', 'This handover is already acknowledged.');
      const now = new Date();
      const after = await repo.updateHandover(id, { acknowledgedAt: now, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'nursing_handover', entityId: id, patientId: before.patientId, summary: `Acknowledged the ${SHIFT_LABELS[before.shift]} handover of ${dayOf(before.shiftDate)}`, changes: { acknowledgedAt: { from: null, to: now.toISOString() } } },
        tx,
      );
      return after;
    });
    return toHandover(row, await handoverNames(ctx, [row]));
  },

  // ---- Intake / output ---------------------------------------------------------------------------

  // One local day of the chart (hospital time zone), with totals and the balance of valid entries.
  async ioChart(ctx: AuthedContext, admissionId: string, date?: string) {
    const admission = await admissionFor(ctx, admissionId, false);
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const day = date ?? todayIn(timezone);
    const { start, end } = dayRangeIn(timezone, day);
    const [rows, patient] = await Promise.all([repo.listIoRange(ctx.user.branchId, admissionId, start, end), patientsService.brief(ctx, admission.patientId)]);
    const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
    await auditService.record(ctx, { action: 'read', entity: 'nursing_io_chart', entityId: admissionId, patientId: admission.patientId, summary: `Viewed the intake/output chart for ${day}` });
    return {
      date: day,
      timezone,
      dayStart: start.toISOString(),
      dayEnd: end.toISOString(),
      admission: { id: admission.id, admissionNumber: admission.admissionNumber, status: admission.status, wardName: admission.wardName, bedCode: admission.bedCode },
      patient: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName },
      entries: rows.map((r) => toIoEntry(r, names)),
      totals: ioTotals(rows),
    };
  },

  async addIoEntry(ctx: AuthedContext, admissionId: string, input: CreateIoEntryInput) {
    const now = Date.now();
    if (input.recordedAt.getTime() > now + IO_AHEAD_MS) throw businessRule('FUTURE_TIME', 'The chart time cannot be in the future.', [{ path: 'recordedAt', message: 'Choose a time now or earlier' }]);
    if (input.recordedAt.getTime() < now - IO_BACK_MS) throw businessRule('TOO_LATE', 'Entries older than 48 hours cannot be added. Write a nursing note instead.', [{ path: 'recordedAt', message: 'Within the last 48 hours' }]);
    const admission = await admissionFor(ctx, admissionId, true);
    const row = await prisma.$transaction(async (tx) => {
      const created = await repo.createIoEntry(
        {
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          patientId: admission.patientId,
          admissionId,
          recordedAt: input.recordedAt,
          kind: input.kind,
          route: input.route,
          volumeMl: input.volumeMl,
          note: input.note,
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'nursing_io_chart', entityId: created.id, patientId: admission.patientId, summary: `Charted ${input.kind === 'INTAKE' ? 'intake' : 'output'} ${input.volumeMl} ml ${ROUTE_WORDS[input.route]}` },
        tx,
      );
      return created;
    });
    return toIoEntry(row, new Map([[ctx.user.id, ctx.user.name]]));
  },

  // Never deleted: the entry stays on the chart, struck out, and leaves the totals.
  async markIoError(ctx: AuthedContext, admissionId: string, entryId: string, input: { version: number; reason: string }) {
    const row = await prisma.$transaction(async (tx) => {
      const before = await repo.findIoEntry(ctx.user.branchId, admissionId, entryId, tx);
      if (!before) throw notFound('Intake/output entry');
      assertVersion('intake/output entry', before, input.version);
      if (before.enteredInError) throw businessRule('ALREADY_IN_ERROR', 'This entry is already marked entered in error.');
      const after = await repo.markIoError(entryId, { errorReason: input.reason, errorBy: ctx.user.id, errorAt: new Date() }, input.version, tx);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'nursing_io_chart', entityId: entryId, patientId: before.patientId, summary: `Marked intake/output entry entered in error: ${input.reason}`, changes: { enteredInError: { from: false, to: true } } },
        tx,
      );
      return after;
    });
    return toIoEntry(row, await usersService.names(ctx, [row.createdBy]));
  },
};
