import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, forbidden, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { HrLeaveApplication, HrLeaveType } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { staffService } from '../staff/index.ts';
import { dayDate, isoDay, ownStaffId, scope, stamp, staffNameOrThrow, DAY } from './hr.shared.ts';
import { hrRepository as repo } from './hr.repository.ts';
import type { ApplyLeaveInput, CreateLeaveTypeInput, ListLeaveQuery, UpdateLeaveTypeInput } from './hr.schemas.ts';

// Calendar days from one date to another, inclusive; a half day is 0.5.
export function leaveDays(fromDate: string, toDate: string, halfDay: boolean) {
  if (halfDay) return 0.5;
  return Math.round((dayDate(toDate).getTime() - dayDate(fromDate).getTime()) / DAY) + 1;
}

// Days of an application that fall inside [from, to].
export function daysWithin(app: Pick<HrLeaveApplication, 'fromDate' | 'toDate' | 'halfDay'>, from: string, to: string) {
  const start = isoDay(app.fromDate) > from ? isoDay(app.fromDate) : from;
  const end = isoDay(app.toDate) < to ? isoDay(app.toDate) : to;
  if (end < start) return 0;
  return app.halfDay ? 0.5 : leaveDays(start, end, false);
}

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

async function leaveOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const row = await repo.findLeave(ctx.user.branchId, id, db);
  if (!row) throw notFound('Leave application');
  return row;
}

export const leaveService = {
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
};
