import { auditService, diffChanges } from '../../audit/index.ts';
import { AppError, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { StaffLeave, StaffMember, StaffSchedule } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { staffRepository as repo } from './staff.repository.ts';
import type { CreateAccountInput, CreateStaffInput, FeesInput, LeaveInput, ListStaffQuery, ScheduleInput, UpdateStaffInput } from './staff.schemas.ts';

const PROFILE_FIELDS = [
  'fullName', 'staffType', 'staffCode', 'designation', 'departmentId', 'specialty', 'qualifications',
  'registrationNumber', 'hprId', 'phone', 'email', 'userId', 'joinedOn', 'isActive',
] as const;

const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Today's date where the hospital is, as YYYY-MM-DD.
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function toStaff(row: StaffMember, departments: Map<string, string>) {
  return {
    ...row,
    joinedOn: row.joinedOn ? isoDate(row.joinedOn) : null,
    department: row.departmentId ? { id: row.departmentId, name: departments.get(row.departmentId) ?? null } : null,
  };
}

function toSession(row: StaffSchedule) {
  return { id: row.id, dayOfWeek: row.dayOfWeek, startTime: clock(row.startMinute), endTime: clock(row.endMinute), slotMinutes: row.slotMinutes, room: row.room };
}

function toLeave(row: StaffLeave) {
  return { id: row.id, startDate: isoDate(row.startDate), endDate: isoDate(row.endDate), reason: row.reason };
}

async function staffOrThrow(ctx: AuthedContext, id: string, db: Db = prisma) {
  const staff = await repo.find(ctx.user.hospitalId, id, db);
  if (!staff) throw notFound('Staff member');
  return staff;
}

function assertDoctor(staff: StaffMember, what: string) {
  if (staff.staffType !== 'DOCTOR') throw businessRule('NOT_A_DOCTOR', `Only doctors have ${what}. Change the staff type to Doctor first.`);
}

async function assertDepartment(ctx: AuthedContext, departmentId: string | null | undefined) {
  if (!departmentId) return;
  const department = await settingsService.getDepartment(ctx, departmentId);
  if (!department) throw businessRule('INVALID_DEPARTMENT', 'Choose a department from this branch.');
}

// A login account can belong to one staff member only.
async function assertLinkableUser(ctx: AuthedContext, userId: string | null | undefined, staffId: string | null, db: Db) {
  if (!userId) return;
  try {
    await usersService.get(ctx, userId);
  } catch (err) {
    if (err instanceof AppError && err.status === 404) throw businessRule('INVALID_USER', 'Choose a login account that exists.');
    throw err;
  }
  const linked = await repo.findByUserId(ctx.user.hospitalId, userId, db);
  if (linked && linked.id !== staffId) throw businessRule('USER_ALREADY_LINKED', `That login account already belongs to ${linked.fullName}.`);
}

export const staffService = {
  // ---- For other modules (appointments, OPD ...) ----

  // Active doctors' working sessions on a date (from the weekly schedule) and whether they are on
  // leave that day. Times are minutes after midnight, hospital local time.
  async doctorsOn(ctx: AuthedContext, date: string, filter: { doctorId?: string; departmentId?: string } = {}, db: Db = prisma) {
    const day = toDate(date);
    const rows = await repo.doctorsOn(ctx.user.hospitalId, day, day.getUTCDay(), { id: filter.doctorId, departmentId: filter.departmentId }, db);
    const departments = await settingsService.departmentNames(ctx, rows.flatMap((r) => (r.departmentId ? [r.departmentId] : [])));
    return rows.map((r) => ({
      id: r.id,
      fullName: r.fullName,
      specialty: r.specialty,
      department: r.departmentId ? { id: r.departmentId, name: departments.get(r.departmentId) ?? null } : null,
      onLeave: r.leaves.length > 0,
      sessions: r.schedules.map((s) => ({ startMinute: s.startMinute, endMinute: s.endMinute, slotMinutes: s.slotMinutes, room: s.room })),
    }));
  },

  // What a prescription prints about the doctor.
  async prescriber(ctx: AuthedContext, id: string, db: Db = prisma) {
    const { fullName, qualifications, specialty, registrationNumber } = await staffOrThrow(ctx, id, db);
    return { fullName, qualifications, specialty, registrationNumber };
  },

  // Paise for this visit type, or null when no fee is set.
  async consultationFee(ctx: AuthedContext, id: string, visitType: string, db: Db = prisma) {
    await staffOrThrow(ctx, id, db);
    return (await repo.findFee(id, visitType, db))?.feeMinor ?? null;
  },

  // Whether this login belongs to an active doctor: only a doctor is recorded as treating a patient.
  async isDoctorLogin(ctx: AuthedContext, userId: string, db: Db = prisma) {
    const staff = await repo.findByUserId(ctx.user.hospitalId, userId, db);
    return Boolean(staff && staff.isActive && staff.staffType === 'DOCTOR');
  },

  // The login of a staff member (a doctor on an order), or null when they have none.
  async userId(ctx: AuthedContext, id: string | null, db: Db = prisma) {
    return id ? repo.findUserId(ctx.user.hospitalId, id, db) : null;
  },

  // id -> name, for lists that show who a record is with.
  async names(ctx: AuthedContext, ids: string[]) {
    const unique = [...new Set(ids)];
    const rows = unique.length > 0 ? await repo.findNames(ctx.user.hospitalId, unique) : [];
    return new Map(rows.map((r) => [r.id, r.fullName]));
  },

  // For reports: id -> name and department id.
  async namesWithDepartment(ctx: AuthedContext, ids: string[]) {
    const unique = [...new Set(ids)];
    const rows = unique.length > 0 ? await repo.findNames(ctx.user.hospitalId, unique) : [];
    return new Map(rows.map((r) => [r.id, { name: r.fullName, departmentId: r.departmentId }]));
  },

  async list(ctx: AuthedContext, query: ListStaffQuery) {
    const { rows, total } = await repo.list(ctx.user.hospitalId, query);
    const departments = await settingsService.departmentNames(ctx, rows.flatMap((r) => (r.departmentId ? [r.departmentId] : [])));
    return toPage(rows.map((r) => toStaff(r, departments)), total, query);
  },

  // Profile, consultation fees, weekly schedule, leave from today on, and the linked login.
  async get(ctx: AuthedContext, id: string) {
    const hospital = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const row = await repo.findWithDetails(ctx.user.hospitalId, id, toDate(todayIn(hospital.timezone)));
    if (!row) throw notFound('Staff member');
    const { fees, schedules, leaves, ...staff } = row;
    const departments = await settingsService.departmentNames(ctx, staff.departmentId ? [staff.departmentId] : []);
    const user = staff.userId ? await usersService.get(ctx, staff.userId).catch(() => null) : null;
    return {
      ...toStaff(staff, departments),
      user: user ? { id: user.id, email: user.email, fullName: user.fullName, roles: user.roles.map((r) => r.name), isActive: user.isActive, version: user.version } : null,
      fees: fees.map(({ visitType, feeMinor }) => ({ visitType, feeMinor })),
      schedule: schedules.map(toSession),
      upcomingLeave: leaves.map(toLeave),
    };
  },

  async create(ctx: AuthedContext, input: CreateStaffInput) {
    await assertDepartment(ctx, input.departmentId);
    const created = await prisma.$transaction(async (tx) => {
      await assertLinkableUser(ctx, input.userId, null, tx);
      const staff = await repo.create(
        {
          ...input,
          joinedOn: input.joinedOn ? toDate(input.joinedOn) : null,
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'staff', entityId: staff.id, summary: `Added ${staff.fullName} to staff` }, tx);
      return staff;
    });
    return this.get(ctx, created.id);
  },

  async update(ctx: AuthedContext, id: string, input: UpdateStaffInput) {
    await assertDepartment(ctx, input.departmentId);
    await prisma.$transaction(async (tx) => {
      const before = await staffOrThrow(ctx, id, tx);
      assertVersion('staff profile', before, input.version);
      await assertLinkableUser(ctx, input.userId, id, tx);
      const { joinedOn, version, ...rest } = input;
      const after = await repo.update(
        id,
        { ...rest, ...(joinedOn !== undefined ? { joinedOn: joinedOn ? toDate(joinedOn) : null } : {}), updatedBy: ctx.user.id },
        tx,
        version,
      );
      const changes = diffChanges(before, after, PROFILE_FIELDS);
      if (changes) {
        const action = before.isActive === after.isActive ? 'update' : after.isActive ? 'reactivate' : 'deactivate';
        await auditService.record(ctx, { action, entity: 'staff', entityId: id, summary: `Updated staff profile of ${after.fullName}`, changes }, tx);
      }
    });
    return this.get(ctx, id);
  },

  // Creates a login account for this staff member and links it, in one transaction: either both
  // happen or neither. Returns the profile, and the temporary password if one was generated.
  async createAccount(ctx: AuthedContext, id: string, input: CreateAccountInput) {
    if (!ctx.user.permissions.has('users.create')) throw forbidden();
    const temporaryPassword = await prisma.$transaction(async (tx) => {
      const staff = await staffOrThrow(ctx, id, tx);
      if (staff.userId) throw businessRule('ALREADY_HAS_LOGIN', `${staff.fullName} already has a login account.`);
      if (!staff.isActive) throw businessRule('STAFF_INACTIVE', `${staff.fullName} is inactive. Mark them active first.`);
      const user = await usersService.create(
        ctx,
        { email: input.email, fullName: staff.fullName, phone: staff.phone, roleIds: input.roleIds, temporaryPassword: input.temporaryPassword },
        tx,
      );
      await repo.update(id, { userId: user.id, email: staff.email ?? input.email, updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'update', entity: 'staff', entityId: id, summary: `Linked new login ${user.email} to ${staff.fullName}` }, tx);
      return user.temporaryPassword;
    });
    return { ...(await this.get(ctx, id)), ...(temporaryPassword ? { temporaryPassword } : {}) };
  },

  // Replaces the doctor's consultation fees. A visit type left out has no fee.
  async setFees(ctx: AuthedContext, id: string, input: FeesInput) {
    await prisma.$transaction(async (tx) => {
      const staff = await staffOrThrow(ctx, id, tx);
      assertVersion('staff profile', staff, input.version);
      assertDoctor(staff, 'consultation fees');
      await repo.update(id, { updatedBy: ctx.user.id }, tx, input.version);
      const before = await repo.listFees(id, tx);
      await repo.replaceFees(
        id,
        input.fees.map((f) => ({ ...f, staffId: id, hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, createdBy: ctx.user.id, updatedBy: ctx.user.id })),
        tx,
      );
      const asMap = (fees: { visitType: string; feeMinor: number }[]) => Object.fromEntries(fees.map((f) => [f.visitType, f.feeMinor]));
      const changes = diffChanges({ fees: asMap(before) }, { fees: asMap(input.fees) }, ['fees']);
      if (changes) await auditService.record(ctx, { action: 'update', entity: 'staff_fees', entityId: id, summary: `Changed consultation fees of ${staff.fullName}`, changes }, tx);
    });
    return this.get(ctx, id);
  },

  // Replaces the doctor's weekly working sessions.
  async setSchedule(ctx: AuthedContext, id: string, input: ScheduleInput) {
    await prisma.$transaction(async (tx) => {
      const staff = await staffOrThrow(ctx, id, tx);
      assertVersion('staff profile', staff, input.version);
      assertDoctor(staff, 'a consultation schedule');
      await repo.update(id, { updatedBy: ctx.user.id }, tx, input.version);
      const before = await repo.listSchedule(id, tx);
      await repo.replaceSchedule(
        id,
        input.sessions.map((s) => ({
          staffId: id,
          dayOfWeek: s.dayOfWeek,
          startMinute: s.startTime,
          endMinute: s.endTime,
          slotMinutes: s.slotMinutes,
          room: s.room,
          hospitalId: ctx.user.hospitalId,
          branchId: ctx.user.branchId,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
        })),
        tx,
      );
      const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const describe = (sessions: { dayOfWeek: number; start: number; end: number; slot: number }[]) =>
        sessions.map((s) => `${DAYS[s.dayOfWeek]} ${clock(s.start)}-${clock(s.end)} /${s.slot}min`).sort();
      const changes = diffChanges(
        { sessions: describe(before.map((s) => ({ dayOfWeek: s.dayOfWeek, start: s.startMinute, end: s.endMinute, slot: s.slotMinutes }))) },
        { sessions: describe(input.sessions.map((s) => ({ dayOfWeek: s.dayOfWeek, start: s.startTime, end: s.endTime, slot: s.slotMinutes }))) },
        ['sessions'],
      );
      if (changes) await auditService.record(ctx, { action: 'update', entity: 'staff_schedule', entityId: id, summary: `Changed weekly schedule of ${staff.fullName}`, changes }, tx);
    });
    return this.get(ctx, id);
  },

  async addLeave(ctx: AuthedContext, id: string, input: LeaveInput) {
    await prisma.$transaction(async (tx) => {
      const staff = await staffOrThrow(ctx, id, tx);
      const startDate = toDate(input.startDate);
      const endDate = toDate(input.endDate);
      const overlap = await repo.findOverlappingLeave(id, startDate, endDate, tx);
      if (overlap) {
        throw businessRule('LEAVE_OVERLAPS', `${staff.fullName} already has leave from ${isoDate(overlap.startDate)} to ${isoDate(overlap.endDate)}.`);
      }
      const leave = await repo.createLeave(
        { staffId: id, startDate, endDate, reason: input.reason, hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId, createdBy: ctx.user.id, updatedBy: ctx.user.id },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'staff_leave', entityId: leave.id, summary: `Added leave for ${staff.fullName}: ${input.startDate} to ${input.endDate}` }, tx);
    });
    return this.get(ctx, id);
  },

  async cancelLeave(ctx: AuthedContext, id: string, leaveId: string) {
    await prisma.$transaction(async (tx) => {
      const staff = await staffOrThrow(ctx, id, tx);
      const leave = await repo.findLeave(id, leaveId, tx);
      if (!leave) throw notFound('Leave');
      await repo.updateLeave(leaveId, { deletedAt: new Date(), updatedBy: ctx.user.id }, tx);
      await auditService.record(ctx, { action: 'delete', entity: 'staff_leave', entityId: leaveId, summary: `Cancelled leave of ${staff.fullName}: ${isoDate(leave.startDate)} to ${isoDate(leave.endDate)}` }, tx);
    });
    return this.get(ctx, id);
  },
};
