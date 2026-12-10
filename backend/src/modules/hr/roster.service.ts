import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { HrShift } from '../../database/generated/client.ts';
import { staffService } from '../staff/index.ts';
import { assertDepartment, addDays, clock, dayDate, isoDay, scope, stamp } from './hr.shared.ts';
import { hrRepository as repo } from './hr.repository.ts';
import type { CreateShiftInput, ListShiftsQuery, RosterQuery, SaveRosterInput, UpdateShiftInput } from './hr.schemas.ts';

// A shift on a day as [start, end) minutes from that day's midnight; crossing midnight ends the next day.
export function shiftSpan(dutyDate: string, shift: Pick<HrShift, 'startMinute' | 'endMinute'>) {
  const base = dayDate(dutyDate).getTime() / 60_000;
  const end = shift.endMinute > shift.startMinute ? shift.endMinute : shift.endMinute + 1440;
  return { start: base + shift.startMinute, end: base + end };
}

export interface RosterDuty {
  staffId: string;
  dutyDate: string;
  shift: Pick<HrShift, 'id' | 'name' | 'startMinute' | 'endMinute'>;
}

// Pairs of duties of one person that overlap in time.
export function findOverlaps(duties: RosterDuty[]) {
  const byStaff = new Map<string, RosterDuty[]>();
  for (const d of duties) byStaff.set(d.staffId, [...(byStaff.get(d.staffId) ?? []), d]);
  const overlaps: { staffId: string; first: RosterDuty; second: RosterDuty }[] = [];
  for (const [staffId, list] of byStaff) {
    const spans = list.map((d) => ({ d, ...shiftSpan(d.dutyDate, d.shift) })).sort((a, b) => a.start - b.start);
    for (let i = 0; i < spans.length; i++) {
      for (let j = i + 1; j < spans.length && spans[j]!.start < spans[i]!.end; j++) {
        overlaps.push({ staffId, first: spans[i]!.d, second: spans[j]!.d });
      }
    }
  }
  return overlaps;
}

const toShift = (s: HrShift) => ({
  id: s.id,
  name: s.name,
  startTime: clock(s.startMinute),
  endTime: clock(s.endMinute),
  crossesMidnight: s.endMinute <= s.startMinute,
  isActive: s.isActive,
  version: s.version,
});

function toDuties(rows: { staffId: string; dutyDate: Date; shift: HrShift }[]): RosterDuty[] {
  return rows.map((r) => ({ staffId: r.staffId, dutyDate: isoDay(r.dutyDate), shift: r.shift }));
}

async function rosterView(ctx: AuthedContext, departmentId: string, weekStart: string, db: Db = prisma) {
  const weekEnd = addDays(weekStart, 6);
  const rows = await repo.rosterForDepartment(ctx.user.branchId, departmentId, dayDate(weekStart), dayDate(weekEnd), db);
  const staffIds = [...new Set(rows.map((r) => r.staffId))];
  const elsewhere = staffIds.length > 0 ? await repo.rosterForStaff(ctx.user.branchId, staffIds, dayDate(addDays(weekStart, -1)), dayDate(addDays(weekEnd, 1)), departmentId, db) : [];
  const names = await staffService.names(ctx, staffIds);
  // Overlaps that involve at least one of this department's duties in the week.
  const own = toDuties(rows);
  const ownSet = new Set(own);
  const inWeek = (d: RosterDuty) => ownSet.has(d) && d.dutyDate >= weekStart && d.dutyDate <= weekEnd;
  const overlaps = findOverlaps([...own, ...toDuties(elsewhere)]).filter((o) => inWeek(o.first) || inWeek(o.second));
  return {
    departmentId,
    weekStart,
    weekEnd,
    entries: rows.map((r) => ({ id: r.id, staffId: r.staffId, staffName: names.get(r.staffId) ?? null, shiftId: r.shiftId, shiftName: r.shift.name, dutyDate: isoDay(r.dutyDate) })),
    warnings: overlaps.map((o) => ({
      staffId: o.staffId,
      staffName: names.get(o.staffId) ?? null,
      message: `${names.get(o.staffId) ?? 'Staff member'} is on ${o.first.shift.name} (${o.first.dutyDate}) and ${o.second.shift.name} (${o.second.dutyDate}) at the same time.`,
    })),
  };
}

export const rosterService = {
  // ---- Shifts ----------------------------------------------------------------------------------

  async listShifts(ctx: AuthedContext, query: ListShiftsQuery) {
    const { rows, total } = await repo.listShifts(ctx.user.branchId, query);
    return toPage(rows.map(toShift), total, query);
  },

  async createShift(ctx: AuthedContext, input: CreateShiftInput) {
    if (input.startTime === input.endTime) throw businessRule('INVALID_SHIFT', 'A shift cannot start and end at the same time.');
    return prisma.$transaction(async (tx) => {
      if (await repo.findShiftByName(ctx.user.branchId, input.name, tx)) throw businessRule('DUPLICATE_SHIFT', `A shift named ${input.name} already exists.`);
      const row = await repo.createShift({ ...scope(ctx), ...stamp(ctx), name: input.name, startMinute: input.startTime, endMinute: input.endTime }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'hr_shift', entityId: row.id, summary: `Added shift ${row.name} ${clock(row.startMinute)}-${clock(row.endMinute)}` }, tx);
      return toShift(row);
    });
  },

  async updateShift(ctx: AuthedContext, id: string, input: UpdateShiftInput) {
    if (input.startTime === input.endTime) throw businessRule('INVALID_SHIFT', 'A shift cannot start and end at the same time.');
    return prisma.$transaction(async (tx) => {
      const before = await repo.findShift(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Shift');
      assertVersion('shift', before, input.version);
      const same = await repo.findShiftByName(ctx.user.branchId, input.name, tx);
      if (same && same.id !== id) throw businessRule('DUPLICATE_SHIFT', `A shift named ${input.name} already exists.`);
      const after = await repo.updateShift(id, { name: input.name, startMinute: input.startTime, endMinute: input.endTime, isActive: input.isActive, updatedBy: ctx.user.id }, input.version, tx);
      const changes = diffChanges(before, after, ['name', 'startMinute', 'endMinute', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'hr_shift', entityId: id, summary: `Updated shift ${after.name}`, changes }, tx);
      return toShift(after);
    });
  },

  // ---- Roster ----------------------------------------------------------------------------------

  async roster(ctx: AuthedContext, query: RosterQuery) {
    await assertDepartment(ctx, query.departmentId);
    return rosterView(ctx, query.departmentId, query.weekStart);
  },

  // Replaces the department's week. Overlapping duties are saved but come back as warnings.
  async saveRoster(ctx: AuthedContext, input: SaveRosterInput) {
    await assertDepartment(ctx, input.departmentId);
    const weekEnd = addDays(input.weekStart, 6);
    if (input.entries.some((e) => e.dutyDate < input.weekStart || e.dutyDate > weekEnd)) {
      throw businessRule('OUTSIDE_WEEK', `Every duty must fall between ${input.weekStart} and ${weekEnd}.`);
    }
    const keys = new Set(input.entries.map((e) => `${e.staffId}|${e.shiftId}|${e.dutyDate}`));
    if (keys.size !== input.entries.length) throw businessRule('DUPLICATE_DUTY', 'The same person is on the same shift twice on one day.');
    const shiftIds = [...new Set(input.entries.map((e) => e.shiftId))];
    const staffIds = [...new Set(input.entries.map((e) => e.staffId))];
    const names = await staffService.names(ctx, staffIds);
    if (staffIds.some((id) => !names.has(id))) throw businessRule('INVALID_STAFF', 'Choose staff members from this hospital.');
    return prisma.$transaction(async (tx) => {
      const shifts = await repo.findShifts(ctx.user.branchId, shiftIds, tx);
      if (shifts.length !== shiftIds.length || shifts.some((s) => !s.isActive)) throw businessRule('INVALID_SHIFT', 'Choose active shifts only.');
      await repo.replaceRoster(
        ctx.user.branchId,
        input.departmentId,
        dayDate(input.weekStart),
        dayDate(weekEnd),
        input.entries.map((e) => ({ ...scope(ctx), ...stamp(ctx), departmentId: input.departmentId, staffId: e.staffId, shiftId: e.shiftId, dutyDate: dayDate(e.dutyDate) })),
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'update', entity: 'hr_roster', entityId: input.departmentId, summary: `Saved the duty roster for the week of ${input.weekStart} (${input.entries.length} duties)` },
        tx,
      );
      return rosterView(ctx, input.departmentId, input.weekStart, tx);
    });
  },
};
