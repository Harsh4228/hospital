import { randomUUID } from 'node:crypto';
import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { detectFileType, fileStorage } from '../../common/file-storage.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { localParts, todayIn } from '../../common/time-zone.ts';
import { prisma, Prisma, type Db } from '../../database/client.ts';
import type { HrAttendance, HrCredential, HrLeaveApplication, HrLeaveType, HrPayrollRun, HrPayslip, HrSalaryStructure, HrShift } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffService } from '../staff/index.ts';
import { hrRepository as repo } from './hr.repository.ts';
import {
  EXPIRY_WARNING_DAYS,
  type ApplyLeaveInput,
  type CreateCredentialInput,
  type CreateLeaveTypeInput,
  type CreateShiftInput,
  type LineItem,
  type ListCredentialsQuery,
  type ListLeaveQuery,
  type ListRunsQuery,
  type ListShiftsQuery,
  type MarkAttendanceInput,
  type RosterQuery,
  type SalaryStructureInput,
  type SaveRosterInput,
  type UpdateCredentialInput,
  type UpdateLeaveTypeInput,
  type UpdateShiftInput,
} from './hr.schemas.ts';

const DAY = 86_400_000;
const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });
export const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, days: number) => isoDay(new Date(dayDate(day).getTime() + days * DAY));
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const monthRange = (year: number, month: number) => {
  const from = `${year}-${String(month).padStart(2, '0')}-01`;
  return { from, to: addDays(from, daysInMonth(year, month) - 1) };
};
const parseMonth = (value: string) => {
  const [y, m] = value.split('-').map(Number) as [number, number];
  return { year: y, month: m };
};

// ---- Rules -------------------------------------------------------------------------------------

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

// Calendar days from one date to another, inclusive; a half day is 0.5.
export function leaveDays(fromDate: string, toDate: string, halfDay: boolean) {
  if (halfDay) return 0.5;
  return Math.round((dayDate(toDate).getTime() - dayDate(fromDate).getTime()) / DAY) + 1;
}

// Days of an application that fall inside [from, to].
function daysWithin(app: Pick<HrLeaveApplication, 'fromDate' | 'toDate' | 'halfDay'>, from: string, to: string) {
  const start = isoDay(app.fromDate) > from ? isoDay(app.fromDate) : from;
  const end = isoDay(app.toDate) < to ? isoDay(app.toDate) : to;
  if (end < start) return 0;
  return app.halfDay ? 0.5 : leaveDays(start, end, false);
}

export interface PayslipFigures {
  payableDays: number;
  earnings: LineItem[];
  deductions: LineItem[];
  grossMinor: number;
  totalDeductionsMinor: number;
  netMinor: number;
}

// Earnings are prorated by payable days (days in the month less absences and unpaid leave). PF is
// on the earned basic, ESI on the earned gross; fixed deductions are taken in full. Paise, rounded.
export function computePayslip(
  structure: Pick<HrSalaryStructure, 'basicMinor' | 'pfRateBp' | 'esiRateBp'> & { allowances: LineItem[]; deductions: LineItem[] },
  monthDays: number,
  absentDays: number,
  unpaidLeaveDays: number,
): PayslipFigures {
  const payableDays = Math.max(0, monthDays - absentDays - unpaidLeaveDays);
  // Tenths of a day keep half days exact in integer maths.
  const prorate = (amount: number) => Math.round((amount * Math.round(payableDays * 10)) / (monthDays * 10));
  const earnings = [{ name: 'Basic', amountMinor: prorate(structure.basicMinor) }, ...structure.allowances.map((a) => ({ name: a.name, amountMinor: prorate(a.amountMinor) }))];
  const grossMinor = earnings.reduce((s, e) => s + e.amountMinor, 0);
  const deductions: LineItem[] = [];
  if (structure.pfRateBp > 0) deductions.push({ name: 'Provident fund', amountMinor: Math.round((earnings[0]!.amountMinor * structure.pfRateBp) / 10_000) });
  if (structure.esiRateBp > 0) deductions.push({ name: 'ESI', amountMinor: Math.round((grossMinor * structure.esiRateBp) / 10_000) });
  deductions.push(...structure.deductions);
  const totalDeductionsMinor = deductions.reduce((s, d) => s + d.amountMinor, 0);
  return { payableDays, earnings, deductions, grossMinor, totalDeductionsMinor, netMinor: Math.max(0, grossMinor - totalDeductionsMinor) };
}

// ---- Shapes ------------------------------------------------------------------------------------

async function timezone(ctx: AuthedContext) {
  return (await settingsService.getHospitalSummary(ctx.user.hospitalId)).timezone;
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

const toLeaveType = (t: HrLeaveType) => ({ id: t.id, code: t.code, name: t.name, yearlyQuota: t.yearlyQuota, isPaid: t.isPaid, isActive: t.isActive, version: t.version });

type LeaveRow = HrLeaveApplication & { leaveType: HrLeaveType };

async function presentLeave(ctx: AuthedContext, rows: LeaveRow[]) {
  const staff = await staffService.names(ctx, rows.map((r) => r.staffId));
  const users = await usersService.names(ctx, rows.flatMap((r) => [r.appliedBy, r.decidedBy]));
  return rows.map((r) => ({
    id: r.id,
    staff: { id: r.staffId, name: staff.get(r.staffId) ?? null },
    leaveType: { id: r.leaveType.id, code: r.leaveType.code, name: r.leaveType.name, isPaid: r.leaveType.isPaid },
    fromDate: isoDay(r.fromDate),
    toDate: isoDay(r.toDate),
    halfDay: r.halfDay,
    days: Number(r.days),
    reason: r.reason,
    status: r.status,
    appliedByName: users.get(r.appliedBy) ?? null,
    decidedByName: r.decidedBy ? (users.get(r.decidedBy) ?? null) : null,
    decidedAt: r.decidedAt,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt,
    version: r.version,
  }));
}

function credentialStatus(c: HrCredential, today: string) {
  if (!c.expiresOn) return 'NO_EXPIRY' as const;
  const exp = isoDay(c.expiresOn);
  if (exp < today) return 'EXPIRED' as const;
  if (exp <= addDays(today, EXPIRY_WARNING_DAYS)) return 'EXPIRING' as const;
  return 'VALID' as const;
}

function toCredential(c: HrCredential, staffName: string | null, today: string) {
  return {
    id: c.id,
    staff: { id: c.staffId, name: staffName },
    kind: c.kind,
    number: c.number,
    authority: c.authority,
    issuedOn: c.issuedOn ? isoDay(c.issuedOn) : null,
    expiresOn: c.expiresOn ? isoDay(c.expiresOn) : null,
    status: credentialStatus(c, today),
    document: c.documentKey ? { fileName: c.documentName, mimeType: c.documentMimeType, sizeBytes: c.documentSize } : null,
    version: c.version,
  };
}

const lines = (value: unknown) => (Array.isArray(value) ? (value as LineItem[]) : []);

const toStructure = (s: HrSalaryStructure, staffName: string | null) => ({
  id: s.id,
  staff: { id: s.staffId, name: staffName },
  basicMinor: s.basicMinor,
  allowances: lines(s.allowances),
  deductions: lines(s.deductions),
  pfRateBp: s.pfRateBp,
  esiRateBp: s.esiRateBp,
  version: s.version,
});

const toPayslip = (p: HrPayslip) => ({
  id: p.id,
  runId: p.runId,
  staffId: p.staffId,
  staffName: p.staffName,
  daysInMonth: p.daysInMonth,
  absentDays: Number(p.absentDays),
  unpaidLeaveDays: Number(p.unpaidLeaveDays),
  payableDays: Number(p.payableDays),
  earnings: lines(p.earnings),
  deductions: lines(p.deductions),
  grossMinor: p.grossMinor,
  totalDeductionsMinor: p.totalDeductionsMinor,
  netMinor: p.netMinor,
});

const toRun = (r: HrPayrollRun) => ({
  id: r.id,
  runNumber: r.runNumber,
  year: r.year,
  month: r.month,
  status: r.status,
  grossMinor: r.grossMinor,
  netMinor: r.netMinor,
  finalisedAt: r.finalisedAt,
  version: r.version,
});

// ---- Helpers -----------------------------------------------------------------------------------

// The staff profile linked to the logged-in user.
async function ownStaffId(ctx: AuthedContext) {
  const page = await staffService.list(ctx, { page: 1, pageSize: 1, userId: ctx.user.id } as Parameters<typeof staffService.list>[1]);
  const me = page.data[0];
  if (!me) throw businessRule('NO_STAFF_PROFILE', 'Your login is not linked to a staff profile. Ask HR to link it.');
  return me.id;
}

async function staffNameOrThrow(ctx: AuthedContext, staffId: string) {
  const name = (await staffService.names(ctx, [staffId])).get(staffId);
  if (!name) throw businessRule('INVALID_STAFF', 'Choose a staff member from this hospital.');
  return name;
}

async function assertDepartment(ctx: AuthedContext, departmentId: string) {
  if (!(await settingsService.getDepartment(ctx, departmentId))) throw businessRule('INVALID_DEPARTMENT', 'Choose a department from this branch.');
}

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

async function leaveBalances(ctx: AuthedContext, staffId: string, year: number, db: Db = prisma) {
  const types = (await repo.listLeaveTypes(ctx.user.branchId, db)).filter((t) => t.isActive);
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const apps = await repo.activeLeaveBetween(ctx.user.branchId, [staffId], dayDate(from), dayDate(to), db);
  return types.map((t) => {
    const mine = apps.filter((a) => a.leaveTypeId === t.id);
    const used = mine.filter((a) => a.status === 'APPROVED').reduce((s, a) => s + daysWithin(a, from, to), 0);
    const pending = mine.filter((a) => a.status === 'PENDING').reduce((s, a) => s + daysWithin(a, from, to), 0);
    return { leaveType: toLeaveType(t), quota: t.yearlyQuota, used, pending, remaining: t.isPaid ? t.yearlyQuota - used - pending : null };
  });
}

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

// Payslips for every staff member with a salary structure, from the month's attendance and leave.
async function buildPayslips(ctx: AuthedContext, run: HrPayrollRun, db: Db) {
  const structures = await repo.allStructures(ctx.user.branchId, db);
  const staffIds = structures.map((s) => s.staffId);
  const { from, to } = monthRange(run.year, run.month);
  const today = todayIn(await timezone(ctx));
  const [attendance, roster, leave, names] = await Promise.all([
    repo.attendanceBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    repo.rosterDaysBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    repo.activeLeaveBetween(ctx.user.branchId, staffIds, dayDate(from), dayDate(to), db),
    staffService.names(ctx, staffIds),
  ]);
  const monthDays = daysInMonth(run.year, run.month);
  return structures.map((s) => {
    const approved = leave.filter((l) => l.staffId === s.staffId && l.status === 'APPROVED');
    const unpaidLeaveDays = approved.filter((l) => !l.leaveType.isPaid).reduce((sum, l) => sum + daysWithin(l, from, to), 0);
    const present = new Set(attendance.filter((a) => a.staffId === s.staffId).map((a) => isoDay(a.workDate)));
    const rostered = new Set(roster.filter((r) => r.staffId === s.staffId).map((r) => isoDay(r.dutyDate)));
    let absentDays = 0;
    for (const d of rostered) {
      if (d >= today || present.has(d)) continue;
      if (approved.some((l) => isoDay(l.fromDate) <= d && isoDay(l.toDate) >= d)) continue;
      absentDays++;
    }
    const figures = computePayslip({ ...s, allowances: lines(s.allowances), deductions: lines(s.deductions) }, monthDays, absentDays, unpaidLeaveDays);
    return {
      ...scope(ctx),
      ...stamp(ctx),
      runId: run.id,
      staffId: s.staffId,
      staffName: names.get(s.staffId) ?? 'Unknown staff member',
      daysInMonth: monthDays,
      absentDays,
      unpaidLeaveDays,
      payableDays: figures.payableDays,
      earnings: figures.earnings,
      deductions: figures.deductions,
      grossMinor: figures.grossMinor,
      totalDeductionsMinor: figures.totalDeductionsMinor,
      netMinor: figures.netMinor,
    };
  });
}

async function runOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const run = await repo.findRun(ctx.user.branchId, id, db);
  if (!run) throw notFound('Payroll run');
  return run;
}

async function leaveOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findLeave(ctx.user.branchId, id, db);
  if (!row) throw notFound('Leave application');
  return row;
}

async function credentialOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findCredential(ctx.user.branchId, id, db);
  if (!row) throw notFound('Credential');
  return row;
}

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export const hrService = {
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

  // ---- Leave types -----------------------------------------------------------------------------

  async listLeaveTypes(ctx: AuthedContext) {
    return { data: (await repo.listLeaveTypes(ctx.user.branchId)).map(toLeaveType) };
  },

  async createLeaveType(ctx: AuthedContext, input: CreateLeaveTypeInput) {
    return prisma.$transaction(async (tx) => {
      if (await repo.findLeaveTypeByCode(ctx.user.branchId, input.code, tx)) throw businessRule('DUPLICATE_LEAVE_TYPE', `Leave type ${input.code} already exists.`);
      const row = await repo.createLeaveType({ ...scope(ctx), ...stamp(ctx), ...input }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'hr_leave_type', entityId: row.id, summary: `Added leave type ${row.name} (${row.yearlyQuota} days a year)` }, tx);
      return toLeaveType(row);
    });
  },

  async updateLeaveType(ctx: AuthedContext, id: string, input: UpdateLeaveTypeInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findLeaveType(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Leave type');
      assertVersion('leave type', before, input.version);
      const same = await repo.findLeaveTypeByCode(ctx.user.branchId, input.code, tx);
      if (same && same.id !== id) throw businessRule('DUPLICATE_LEAVE_TYPE', `Leave type ${input.code} already exists.`);
      const { version, ...data } = input;
      const after = await repo.updateLeaveType(id, { ...data, updatedBy: ctx.user.id }, version, tx);
      const changes = diffChanges(before, after, ['code', 'name', 'yearlyQuota', 'isPaid', 'isActive'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'hr_leave_type', entityId: id, summary: `Updated leave type ${after.name}`, changes }, tx);
      return toLeaveType(after);
    });
  },

  // ---- Leave applications ----------------------------------------------------------------------

  async listLeave(ctx: AuthedContext, query: ListLeaveQuery) {
    const { rows, total } = await repo.listLeave(ctx.user.branchId, query, null);
    return toPage(await presentLeave(ctx, rows), total, query);
  },

  async listOwnLeave(ctx: AuthedContext, query: Omit<ListLeaveQuery, 'status' | 'staffId'>) {
    const staffId = await ownStaffId(ctx);
    const { rows, total } = await repo.listLeave(ctx.user.branchId, { ...query, status: undefined, staffId }, null);
    return toPage(await presentLeave(ctx, rows), total, query);
  },

  async balance(ctx: AuthedContext, staffId: string, year: number) {
    await staffNameOrThrow(ctx, staffId);
    return { staffId, year, balances: await leaveBalances(ctx, staffId, year) };
  },

  async ownBalance(ctx: AuthedContext, year: number) {
    const staffId = await ownStaffId(ctx);
    return { staffId, year, balances: await leaveBalances(ctx, staffId, year) };
  },

  // Applies for the user's own leave, or (with hr.leave.approve) for someone else.
  async applyLeave(ctx: AuthedContext, input: ApplyLeaveInput) {
    const own = await ownStaffId(ctx).catch(() => null);
    const staffId = input.staffId ?? own;
    if (!staffId) throw businessRule('NO_STAFF_PROFILE', 'Your login is not linked to a staff profile. Ask HR to link it.');
    if (staffId !== own && !ctx.user.permissions.has('hr.leave.approve')) throw forbidden('You can apply for your own leave only.');
    await staffNameOrThrow(ctx, staffId);
    const days = leaveDays(input.fromDate, input.toDate, input.halfDay);
    const year = Number(input.fromDate.slice(0, 4));
    const row = await prisma.$transaction(async (tx) => {
      await repo.lockStaffLeave(staffId, tx);
      const type = await repo.findLeaveType(ctx.user.branchId, input.leaveTypeId, tx);
      if (!type || !type.isActive) throw businessRule('INVALID_LEAVE_TYPE', 'Choose an active leave type.');
      const clash = await repo.activeLeaveBetween(ctx.user.branchId, [staffId], dayDate(input.fromDate), dayDate(input.toDate), tx);
      if (clash.length > 0) throw businessRule('LEAVE_OVERLAP', `Leave from ${isoDay(clash[0]!.fromDate)} to ${isoDay(clash[0]!.toDate)} is already applied for in these dates.`);
      if (type.isPaid) {
        const balance = (await leaveBalances(ctx, staffId, year, tx)).find((b) => b.leaveType.id === type.id);
        const remaining = balance?.remaining ?? type.yearlyQuota;
        if (days > remaining) throw businessRule('INSUFFICIENT_BALANCE', `Only ${remaining} days of ${type.name} are left for ${year}.`, { remaining });
      }
      const created = await repo.createLeave(
        { ...scope(ctx), ...stamp(ctx), staffId, leaveTypeId: type.id, fromDate: dayDate(input.fromDate), toDate: dayDate(input.toDate), halfDay: input.halfDay, days, reason: input.reason, appliedBy: ctx.user.id },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'hr_leave', entityId: created.id, summary: `Applied for ${days} days of ${type.name} from ${input.fromDate}` }, tx);
      return created;
    });
    return (await presentLeave(ctx, [row]))[0]!;
  },

  async decideLeave(ctx: AuthedContext, id: string, version: number, decision: 'APPROVED' | 'REJECTED', note: string | null) {
    const own = await ownStaffId(ctx).catch(() => null);
    const row = await prisma.$transaction(async (tx) => {
      const before = await leaveOrThrow(ctx, id, tx);
      assertVersion('leave application', before, version);
      if (before.status !== 'PENDING') throw businessRule('LEAVE_NOT_PENDING', 'This application has already been decided or cancelled.');
      if (before.staffId === own || before.appliedBy === ctx.user.id) throw businessRule('SELF_APPROVAL', 'Someone else must decide your own leave application.');
      const after = await repo.updateLeave(id, { status: decision, decidedBy: ctx.user.id, decidedAt: new Date(), decisionNote: note, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_leave', entityId: id, summary: `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} leave from ${isoDay(before.fromDate)}` }, tx);
      return after;
    });
    return (await presentLeave(ctx, [row]))[0]!;
  },

  // The applicant cancels their own; HR (hr.leave.approve) can cancel anyone's.
  async cancelLeave(ctx: AuthedContext, id: string, version: number) {
    const own = await ownStaffId(ctx).catch(() => null);
    const row = await prisma.$transaction(async (tx) => {
      const before = await leaveOrThrow(ctx, id, tx);
      assertVersion('leave application', before, version);
      if (before.staffId !== own && before.appliedBy !== ctx.user.id && !ctx.user.permissions.has('hr.leave.approve')) throw forbidden('You can cancel your own leave only.');
      if (before.status !== 'PENDING' && before.status !== 'APPROVED') throw businessRule('LEAVE_NOT_ACTIVE', 'Only pending or approved leave can be cancelled.');
      const after = await repo.updateLeave(id, { status: 'CANCELLED', updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_leave', entityId: id, summary: `Cancelled leave from ${isoDay(before.fromDate)}` }, tx);
      return after;
    });
    return (await presentLeave(ctx, [row]))[0]!;
  },

  // ---- Credentials -----------------------------------------------------------------------------

  async listCredentials(ctx: AuthedContext, query: ListCredentialsQuery) {
    const today = todayIn(await timezone(ctx));
    const { rows, total } = await repo.listCredentials(ctx.user.branchId, query, query.expiring ? dayDate(addDays(today, EXPIRY_WARNING_DAYS)) : null);
    const names = await staffService.names(ctx, rows.map((r) => r.staffId));
    return toPage(rows.map((r) => toCredential(r, names.get(r.staffId) ?? null, today)), total, query);
  },

  async createCredential(ctx: AuthedContext, input: CreateCredentialInput) {
    const name = await staffNameOrThrow(ctx, input.staffId);
    if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) throw businessRule('INVALID_DATE', 'The expiry is before the issue date.');
    const today = todayIn(await timezone(ctx));
    return prisma.$transaction(async (tx) => {
      const row = await repo.createCredential(
        { ...scope(ctx), ...stamp(ctx), ...input, issuedOn: input.issuedOn ? dayDate(input.issuedOn) : null, expiresOn: input.expiresOn ? dayDate(input.expiresOn) : null },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'hr_credential', entityId: row.id, summary: `Added ${row.kind} for ${name}` }, tx);
      return toCredential(row, name, today);
    });
  },

  async updateCredential(ctx: AuthedContext, id: string, input: UpdateCredentialInput) {
    if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) throw businessRule('INVALID_DATE', 'The expiry is before the issue date.');
    const today = todayIn(await timezone(ctx));
    return prisma.$transaction(async (tx) => {
      const before = await credentialOrThrow(ctx, id, tx);
      assertVersion('credential', before, input.version);
      const { version, ...data } = input;
      const after = await repo.updateCredential(
        id,
        { ...data, issuedOn: data.issuedOn ? dayDate(data.issuedOn) : null, expiresOn: data.expiresOn ? dayDate(data.expiresOn) : null, updatedBy: ctx.user.id },
        version,
        tx,
      );
      const changes = diffChanges(before, after, ['kind', 'number', 'authority', 'issuedOn', 'expiresOn'] as const);
      await auditService.record(ctx, { action: 'update', entity: 'hr_credential', entityId: id, summary: `Updated ${after.kind}`, changes }, tx);
      const name = (await staffService.names(ctx, [after.staffId])).get(after.staffId) ?? null;
      return toCredential(after, name, today);
    });
  },

  async uploadCredentialDocument(ctx: AuthedContext, id: string, file: UploadedFile | undefined) {
    if (!file || file.size === 0) throw businessRule('FILE_REQUIRED', 'Choose a file to upload.');
    const type = detectFileType(file.buffer);
    if (!type) throw businessRule('UNSUPPORTED_FILE_TYPE', 'Upload a PDF, JPEG or PNG file.');
    const existing = await credentialOrThrow(ctx, id);
    // The file is written first; a failed save leaves only an unreferenced file behind.
    const key = `hr/credentials/${existing.staffId}/${randomUUID()}.${type.extension}`;
    await fileStorage.put(key, file.buffer, type.mimeType);
    const today = todayIn(await timezone(ctx));
    const fileName = `${file.originalname.replace(/\.[^.]*$/, '').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'credential'}.${type.extension}`;
    return prisma.$transaction(async (tx) => {
      const after = await repo.updateCredential(id, { documentKey: key, documentName: fileName, documentMimeType: type.mimeType, documentSize: file.size, updatedBy: ctx.user.id }, undefined, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_credential', entityId: id, summary: `Uploaded the document for ${after.kind}` }, tx);
      const name = (await staffService.names(ctx, [after.staffId])).get(after.staffId) ?? null;
      return toCredential(after, name, today);
    });
  },

  async openCredentialDocument(ctx: AuthedContext, id: string) {
    const row = await credentialOrThrow(ctx, id);
    if (!row.documentKey) throw notFound('Credential document');
    const stream = await fileStorage.read(row.documentKey);
    if (!stream) throw notFound('Credential document');
    return { stream, mimeType: row.documentMimeType ?? 'application/octet-stream', fileName: row.documentName ?? 'credential', sizeBytes: row.documentSize ?? 0 };
  },

  // ---- Salary structures -----------------------------------------------------------------------

  async listStructures(ctx: AuthedContext, query: { page: number; pageSize: number }) {
    const { rows, total } = await repo.listStructures(ctx.user.branchId, query);
    const names = await staffService.names(ctx, rows.map((r) => r.staffId));
    return toPage(rows.map((r) => toStructure(r, names.get(r.staffId) ?? null)), total, query);
  },

  async getStructure(ctx: AuthedContext, staffId: string) {
    const name = await staffNameOrThrow(ctx, staffId);
    const row = await repo.findStructure(ctx.user.branchId, staffId);
    if (!row) throw notFound('Salary structure');
    return toStructure(row, name);
  },

  // Amounts are not written to the audit log; only that the structure changed.
  async saveStructure(ctx: AuthedContext, staffId: string, input: SalaryStructureInput) {
    const name = await staffNameOrThrow(ctx, staffId);
    return prisma.$transaction(async (tx) => {
      const before = await repo.findStructure(ctx.user.branchId, staffId, tx);
      const data = { basicMinor: input.basicMinor, allowances: input.allowances, deductions: input.deductions, pfRateBp: input.pfRateBp, esiRateBp: input.esiRateBp, updatedBy: ctx.user.id };
      let row: HrSalaryStructure;
      if (before) {
        if (input.version === undefined) throw businessRule('VERSION_REQUIRED', 'Reload the page and try again.');
        assertVersion('salary structure', before, input.version);
        row = await repo.updateStructure(before.id, data, input.version, tx);
      } else {
        row = await repo.createStructure({ ...scope(ctx), ...data, createdBy: ctx.user.id, staffId }, tx);
      }
      await auditService.record(ctx, { action: before ? 'update' : 'create', entity: 'hr_salary_structure', entityId: row.id, summary: `${before ? 'Changed' : 'Set'} the salary structure of ${name}` }, tx);
      return toStructure(row, name);
    });
  },

  // ---- Payroll runs ----------------------------------------------------------------------------

  async listRuns(ctx: AuthedContext, query: ListRunsQuery) {
    const { rows, total } = await repo.listRuns(ctx.user.branchId, query);
    return toPage(rows.map(toRun), total, query);
  },

  async getRun(ctx: AuthedContext, id: string) {
    const run = await runOrThrow(ctx, id);
    await auditService.record(ctx, { action: 'read', entity: 'hr_payroll_run', entityId: id, summary: `Viewed payroll ${run.runNumber}` });
    return { ...toRun(run), payslips: run.payslips.map(toPayslip) };
  },

  async createRun(ctx: AuthedContext, input: { year: number; month: number }) {
    const id = await prisma.$transaction(async (tx) => {
      if (await repo.findRunByPeriod(ctx.user.branchId, input.year, input.month, tx)) {
        throw businessRule('RUN_EXISTS', `Payroll for ${input.year}-${String(input.month).padStart(2, '0')} already exists. Open it and recompute.`);
      }
      const runNumber = await settingsService.nextId(ctx, 'hr_payroll_run', tx);
      const run = await repo.createRun({ ...scope(ctx), ...stamp(ctx), runNumber, year: input.year, month: input.month }, tx);
      const payslips = await buildPayslips(ctx, run, tx);
      await repo.replacePayslips(run.id, payslips, tx);
      await repo.updateRun(run.id, { grossMinor: payslips.reduce((s, p) => s + p.grossMinor, 0), netMinor: payslips.reduce((s, p) => s + p.netMinor, 0) }, undefined, tx);
      await auditService.record(ctx, { action: 'create', entity: 'hr_payroll_run', entityId: run.id, summary: `Ran payroll ${runNumber} for ${input.year}-${String(input.month).padStart(2, '0')} (${payslips.length} payslips)` }, tx);
      return run.id;
    });
    return this.getRun(ctx, id);
  },

  // Recomputes a draft from the latest attendance, leave and salary structures.
  async recomputeRun(ctx: AuthedContext, id: string, version: number) {
    await prisma.$transaction(async (tx) => {
      const run = await runOrThrow(ctx, id, tx);
      assertVersion('payroll run', run, version);
      if (run.status !== 'DRAFT') throw businessRule('RUN_LOCKED', 'This payroll is finalised and cannot change.');
      const payslips = await buildPayslips(ctx, run, tx);
      await repo.replacePayslips(run.id, payslips, tx);
      await repo.updateRun(run.id, { grossMinor: payslips.reduce((s, p) => s + p.grossMinor, 0), netMinor: payslips.reduce((s, p) => s + p.netMinor, 0), updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_payroll_run', entityId: id, summary: `Recomputed payroll ${run.runNumber}` }, tx);
    });
    return this.getRun(ctx, id);
  },

  async finaliseRun(ctx: AuthedContext, id: string, version: number) {
    await prisma.$transaction(async (tx) => {
      const run = await runOrThrow(ctx, id, tx);
      assertVersion('payroll run', run, version);
      if (run.status !== 'DRAFT') throw businessRule('RUN_LOCKED', 'This payroll is already finalised.');
      if (run.payslips.length === 0) throw businessRule('RUN_EMPTY', 'There are no payslips. Set salary structures, then recompute.');
      await repo.updateRun(id, { status: 'FINALISED', finalisedAt: new Date(), finalisedBy: ctx.user.id, updatedBy: ctx.user.id }, version, tx);
      await auditService.record(ctx, { action: 'update', entity: 'hr_payroll_run', entityId: id, summary: `Finalised payroll ${run.runNumber}` }, tx);
    });
    return this.getRun(ctx, id);
  },

  async getPayslip(ctx: AuthedContext, id: string) {
    const row = await repo.findPayslip(ctx.user.branchId, id);
    if (!row) throw notFound('Payslip');
    await auditService.record(ctx, { action: 'read', entity: 'hr_payslip', entityId: id, summary: `Viewed the payslip of ${row.staffName} (${row.run.runNumber})` });
    return { ...toPayslip(row), run: toRun(row.run) };
  },
};
