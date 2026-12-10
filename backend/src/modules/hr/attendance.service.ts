import { auditService } from '../../audit/index.ts';
import { businessRule } from '../../common/errors.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { localParts, todayIn } from '../../common/time-zone.ts';
import { prisma, Prisma } from '../../database/client.ts';
import type { HrAttendance } from '../../database/generated/client.ts';
import { staffService } from '../staff/index.ts';
import { addDays, dayDate, daysInMonth, isoDay, monthRange, ownStaffId, parseMonth, scope, stamp, staffNameOrThrow, timezone } from './hr.shared.ts';
import { hrRepository as repo } from './hr.repository.ts';
import type { MarkAttendanceInput } from './hr.schemas.ts';

const toAttendance = (a: HrAttendance) => ({
  id: a.id,
  staffId: a.staffId,
  workDate: isoDay(a.workDate),
  checkInAt: a.checkInAt,
  checkOutAt: a.checkOutAt,
  source: a.source,
  note: a.note,
  version: a.version,
});

// Under this many hours between check-in and check-out counts as a half day.
export const HALF_DAY_MINUTES = 4.5 * 60;
// A 24-hour duty plus a late check-out; an open check-in older than this was a forgotten check-out.
export const MAX_SHIFT_MINUTES = 26 * 60;

// One day's status for the attendance calendar. Approved half-day leave, or checking out
// before HALF_DAY_MINUTES of work, is a half day. A day still open (no check-out) is present.
export function dayStatus(input: {
  mark: { checkInAt: Date; checkOutAt: Date | null } | null | undefined;
  leave: { halfDay: boolean } | null | undefined;
  rostered: boolean;
  past: boolean;
}): 'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'LEAVE' | 'OFF' {
  const { mark, leave, rostered, past } = input;
  if (mark) {
    if (leave?.halfDay) return 'HALF_DAY';
    const worked = mark.checkOutAt ? (mark.checkOutAt.getTime() - mark.checkInAt.getTime()) / 60_000 : null;
    return worked !== null && worked < HALF_DAY_MINUTES ? 'HALF_DAY' : 'PRESENT';
  }
  if (leave) return leave.halfDay ? 'HALF_DAY' : 'LEAVE';
  return rostered && past ? 'ABSENT' : 'OFF';
}

async function monthAttendance(ctx: AuthedContext, staffId: string, value: string) {
  const { year, month } = parseMonth(value);
  const { from, to } = monthRange(year, month);
  const [attendance, roster, leave] = await Promise.all([
    repo.attendanceBetween(ctx.user.branchId, [staffId], dayDate(from), dayDate(to)),
    repo.rosterDaysBetween(ctx.user.branchId, [staffId], dayDate(from), dayDate(to)),
    repo.activeLeaveBetween(ctx.user.branchId, [staffId], dayDate(from), dayDate(to)),
  ]);
  const today = todayIn(await timezone(ctx));
  const days = [];
  const summary = { present: 0, halfDay: 0, absent: 0, onLeave: 0, off: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const mark = attendance.find((a) => isoDay(a.workDate) === d);
    const shifts = roster.filter((r) => isoDay(r.dutyDate) === d).map((r) => r.shift.name);
    const onLeave = leave.find((l) => l.status === 'APPROVED' && isoDay(l.fromDate) <= d && isoDay(l.toDate) >= d);
    const status = dayStatus({ mark, leave: onLeave, rostered: shifts.length > 0, past: d < today });
    if (status === 'PRESENT') summary.present++;
    else if (status === 'HALF_DAY') summary.halfDay++;
    else if (status === 'ABSENT') summary.absent++;
    else if (status === 'LEAVE') summary.onLeave++;
    else summary.off++;
    days.push({ date: d, status, shifts, attendance: mark ? toAttendance(mark) : null, leaveType: onLeave ? onLeave.leaveType.name : null });
  }
  return { staffId, staffName: (await staffService.names(ctx, [staffId])).get(staffId) ?? null, month: value, days, summary };
}

export const attendanceService = {
  // ---- Attendance ------------------------------------------------------------------------------

  async checkIn(ctx: AuthedContext, staffId: string, at: Date | null, note: string | null, source: 'SELF' | 'HR') {
    await staffNameOrThrow(ctx, staffId);
    const tz = await timezone(ctx);
    const when = source === 'SELF' || !at ? new Date() : at;
    if (when.getTime() > Date.now() + 5 * 60_000) throw businessRule('FUTURE_TIME', 'The check-in time is in the future.');
    // The work day is the hospital-local date of the check-in, not the UTC date.
    const workDate = localParts(tz, when).day;
    const already = (row: { checkInAt: Date }) =>
      businessRule('ALREADY_CHECKED_IN', `Already checked in today at ${localParts(tz, row.checkInAt).time}.`, { checkInAt: row.checkInAt });
    try {
      return await prisma.$transaction(async (tx) => {
        const existing = await repo.findAttendance(staffId, dayDate(workDate), tx);
        if (existing) throw already(existing);
        const row = await repo.createAttendance({ ...scope(ctx), ...stamp(ctx), staffId, workDate: dayDate(workDate), checkInAt: when, source, note }, tx);
        await auditService.record(ctx, { action: 'create', entity: 'hr_attendance', entityId: row.id, summary: `Checked in for ${workDate}${source === 'SELF' ? ' (self)' : ''}` }, tx);
        return toAttendance(row);
      });
    } catch (error) {
      // Two check-ins racing: the unique (staff, day) index refuses the second; say so plainly.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await repo.findAttendance(staffId, dayDate(workDate));
        throw existing ? already(existing) : businessRule('ALREADY_CHECKED_IN', 'Already checked in today.');
      }
      throw error;
    }
  },

  async checkOut(ctx: AuthedContext, staffId: string, at: Date | null, note: string | null, source: 'SELF' | 'HR') {
    await staffNameOrThrow(ctx, staffId);
    const tz = await timezone(ctx);
    const when = source === 'SELF' || !at ? new Date() : at;
    if (when.getTime() > Date.now() + 5 * 60_000) throw businessRule('FUTURE_TIME', 'The check-out time is in the future.');
    const today = localParts(tz, when).day;
    // A night shift checks out the day after it checked in.
    const since = addDays(today, -1);
    return prisma.$transaction(async (tx) => {
      const found = await repo.findOpenAttendance(staffId, dayDate(since), tx);
      // An open check-in more than a shift ago was a forgotten check-out, not this shift.
      const open = found && when.getTime() - found.checkInAt.getTime() <= MAX_SHIFT_MINUTES * 60_000 ? found : null;
      if (!open) {
        const closed = await repo.findAttendance(staffId, dayDate(today), tx);
        if (closed?.checkOutAt) throw businessRule('ALREADY_CHECKED_OUT', `Already checked out today at ${localParts(tz, closed.checkOutAt).time}.`);
        throw businessRule('NOT_CHECKED_IN', 'There is no open check-in to close. Check in first.');
      }
      if (when <= open.checkInAt) throw businessRule('INVALID_TIME', 'The check-out must be after the check-in.');
      // Pinned to the version read: two check-outs racing cannot both close the record.
      const row = await repo.updateAttendance(open.id, { checkOutAt: when, note: note ?? open.note, updatedBy: ctx.user.id }, tx, open.version);
      await auditService.record(ctx, { action: 'update', entity: 'hr_attendance', entityId: row.id, summary: `Checked out for ${isoDay(row.workDate)}${source === 'SELF' ? ' (self)' : ''}` }, tx);
      return toAttendance(row);
    });
  },

  async markIn(ctx: AuthedContext, input: MarkAttendanceInput) {
    return this.checkIn(ctx, input.staffId, input.at, input.note, 'HR');
  },

  async markOut(ctx: AuthedContext, input: MarkAttendanceInput) {
    return this.checkOut(ctx, input.staffId, input.at, input.note, 'HR');
  },

  async selfIn(ctx: AuthedContext, note: string | null) {
    return this.checkIn(ctx, await ownStaffId(ctx), null, note, 'SELF');
  },

  async selfOut(ctx: AuthedContext, note: string | null) {
    return this.checkOut(ctx, await ownStaffId(ctx), null, note, 'SELF');
  },

  async monthAttendance(ctx: AuthedContext, staffId: string, month: string) {
    await staffNameOrThrow(ctx, staffId);
    return monthAttendance(ctx, staffId, month);
  },

  async selfMonthAttendance(ctx: AuthedContext, month: string) {
    return monthAttendance(ctx, await ownStaffId(ctx), month);
  },
};
