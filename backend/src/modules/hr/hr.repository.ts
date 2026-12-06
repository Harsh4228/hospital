import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListCredentialsQuery, ListLeaveQuery, ListRunsQuery, ListShiftsQuery } from './hr.schemas.ts';

export const hrRepository = {
  // ---- Shifts ----------------------------------------------------------------------------------

  async listShifts(branchId: string, query: ListShiftsQuery) {
    const where: Prisma.HrShiftWhereInput = { branchId, ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}) };
    const [rows, total] = await prisma.$transaction([
      prisma.hrShift.findMany({
        where,
        orderBy: orderByFor<string, Prisma.HrShiftOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), startMinute: (d) => ({ startMinute: d }) },
          [{ startMinute: 'asc' }, { name: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.hrShift.count({ where }),
    ]);
    return { rows, total };
  },

  async findShift(branchId: string, id: string, db: Db = prisma) {
    return db.hrShift.findFirst({ where: { branchId, id } });
  },

  async findShifts(branchId: string, ids: string[], db: Db = prisma) {
    return db.hrShift.findMany({ where: { branchId, id: { in: ids } } });
  },

  async findShiftByName(branchId: string, name: string, db: Db = prisma) {
    return db.hrShift.findFirst({ where: { branchId, name: { equals: name, mode: 'insensitive' } } });
  },

  async createShift(data: Prisma.HrShiftUncheckedCreateInput, db: Db) {
    return db.hrShift.create({ data });
  },

  async updateShift(id: string, data: Prisma.HrShiftUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.hrShift.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Roster ----------------------------------------------------------------------------------

  async rosterForDepartment(branchId: string, departmentId: string, from: Date, to: Date, db: Db = prisma) {
    return db.hrRosterEntry.findMany({
      where: { branchId, departmentId, dutyDate: { gte: from, lte: to } },
      include: { shift: true },
      orderBy: [{ dutyDate: 'asc' }, { shift: { startMinute: 'asc' } }],
    });
  },

  // Duties of these staff in the date range on other departments' rosters (for overlap checks).
  async rosterForStaff(branchId: string, staffIds: string[], from: Date, to: Date, excludeDepartmentId: string | null, db: Db = prisma) {
    return db.hrRosterEntry.findMany({
      where: { branchId, staffId: { in: staffIds }, dutyDate: { gte: from, lte: to }, ...(excludeDepartmentId ? { departmentId: { not: excludeDepartmentId } } : {}) },
      include: { shift: true },
    });
  },

  async replaceRoster(branchId: string, departmentId: string, from: Date, to: Date, entries: Prisma.HrRosterEntryCreateManyInput[], db: Db) {
    await db.hrRosterEntry.deleteMany({ where: { branchId, departmentId, dutyDate: { gte: from, lte: to } } });
    if (entries.length > 0) await db.hrRosterEntry.createMany({ data: entries });
  },

  // ---- Attendance ------------------------------------------------------------------------------

  async findAttendance(staffId: string, workDate: Date, db: Db = prisma) {
    return db.hrAttendance.findUnique({ where: { staffId_workDate: { staffId, workDate } } });
  },

  // The latest open check-in (no check-out yet) on or after a date: a night shift checks out the next day.
  async findOpenAttendance(staffId: string, since: Date, db: Db = prisma) {
    return db.hrAttendance.findFirst({ where: { staffId, checkOutAt: null, workDate: { gte: since } }, orderBy: { workDate: 'desc' } });
  },

  async createAttendance(data: Prisma.HrAttendanceUncheckedCreateInput, db: Db) {
    return db.hrAttendance.create({ data });
  },

  async updateAttendance(id: string, data: Prisma.HrAttendanceUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.hrAttendance.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async attendanceBetween(branchId: string, staffIds: string[] | null, from: Date, to: Date, db: Db = prisma) {
    return db.hrAttendance.findMany({
      where: { branchId, ...(staffIds ? { staffId: { in: staffIds } } : {}), workDate: { gte: from, lte: to } },
      orderBy: { workDate: 'asc' },
    });
  },

  async rosterDaysBetween(branchId: string, staffIds: string[] | null, from: Date, to: Date, db: Db = prisma) {
    return db.hrRosterEntry.findMany({
      where: { branchId, ...(staffIds ? { staffId: { in: staffIds } } : {}), dutyDate: { gte: from, lte: to } },
      select: { staffId: true, dutyDate: true, shift: { select: { name: true } } },
    });
  },

  // ---- Leave types -----------------------------------------------------------------------------

  async listLeaveTypes(branchId: string, db: Db = prisma) {
    return db.hrLeaveType.findMany({ where: { branchId }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] });
  },

  async findLeaveType(branchId: string, id: string, db: Db = prisma) {
    return db.hrLeaveType.findFirst({ where: { branchId, id } });
  },

  async findLeaveTypeByCode(branchId: string, code: string, db: Db = prisma) {
    return db.hrLeaveType.findFirst({ where: { branchId, code } });
  },

  async createLeaveType(data: Prisma.HrLeaveTypeUncheckedCreateInput, db: Db) {
    return db.hrLeaveType.create({ data });
  },

  async updateLeaveType(id: string, data: Prisma.HrLeaveTypeUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.hrLeaveType.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Leave applications ----------------------------------------------------------------------

  // Serialises leave applications of one staff member, so two cannot both use the last day of quota.
  async lockStaffLeave(staffId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`hr:leave:${staffId}`}))`;
  },

  async listLeave(branchId: string, query: ListLeaveQuery, staffIds: string[] | null) {
    const where: Prisma.HrLeaveApplicationWhereInput = {
      branchId,
      status: query.status,
      ...(query.staffId ? { staffId: query.staffId } : staffIds ? { staffId: { in: staffIds } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.hrLeaveApplication.findMany({
        where,
        include: { leaveType: true },
        orderBy: orderByFor<string, Prisma.HrLeaveApplicationOrderByWithRelationInput>(
          query.sort,
          { fromDate: (d) => ({ fromDate: d }), createdAt: (d) => ({ createdAt: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.hrLeaveApplication.count({ where }),
    ]);
    return { rows, total };
  },

  async findLeave(branchId: string, id: string, db: Db = prisma) {
    return db.hrLeaveApplication.findFirst({ where: { branchId, id }, include: { leaveType: true } });
  },

  async createLeave(data: Prisma.HrLeaveApplicationUncheckedCreateInput, db: Db) {
    return db.hrLeaveApplication.create({ data, include: { leaveType: true } });
  },

  async updateLeave(id: string, data: Prisma.HrLeaveApplicationUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.hrLeaveApplication.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: { leaveType: true } });
  },

  // Pending and approved applications overlapping a date range.
  async activeLeaveBetween(branchId: string, staffIds: string[] | null, from: Date, to: Date, db: Db = prisma) {
    return db.hrLeaveApplication.findMany({
      where: {
        branchId,
        ...(staffIds ? { staffId: { in: staffIds } } : {}),
        status: { in: ['PENDING', 'APPROVED'] },
        fromDate: { lte: to },
        toDate: { gte: from },
      },
      include: { leaveType: true },
    });
  },

  // ---- Credentials -----------------------------------------------------------------------------

  async listCredentials(branchId: string, query: ListCredentialsQuery, expiringBefore: Date | null) {
    const where: Prisma.HrCredentialWhereInput = {
      branchId,
      deletedAt: null,
      staffId: query.staffId,
      ...(expiringBefore ? { expiresOn: { not: null, lte: expiringBefore } } : {}),
      ...(query.search
        ? { OR: [{ kind: { contains: query.search, mode: 'insensitive' } }, { number: { contains: query.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.hrCredential.findMany({
        where,
        orderBy: orderByFor<string, Prisma.HrCredentialOrderByWithRelationInput>(
          query.sort,
          { expiresOn: (d) => ({ expiresOn: { sort: d, nulls: 'last' } }), kind: (d) => ({ kind: d }) },
          [{ expiresOn: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.hrCredential.count({ where }),
    ]);
    return { rows, total };
  },

  async findCredential(branchId: string, id: string, db: Db = prisma) {
    return db.hrCredential.findFirst({ where: { branchId, id, deletedAt: null } });
  },

  async createCredential(data: Prisma.HrCredentialUncheckedCreateInput, db: Db) {
    return db.hrCredential.create({ data });
  },

  async updateCredential(id: string, data: Prisma.HrCredentialUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.hrCredential.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Salary structures -----------------------------------------------------------------------

  async listStructures(branchId: string, page: { page: number; pageSize: number }) {
    const where: Prisma.HrSalaryStructureWhereInput = { branchId };
    const [rows, total] = await prisma.$transaction([
      prisma.hrSalaryStructure.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], ...skipTake(page) }),
      prisma.hrSalaryStructure.count({ where }),
    ]);
    return { rows, total };
  },

  async allStructures(branchId: string, db: Db = prisma) {
    return db.hrSalaryStructure.findMany({ where: { branchId } });
  },

  async findStructure(branchId: string, staffId: string, db: Db = prisma) {
    return db.hrSalaryStructure.findFirst({ where: { branchId, staffId } });
  },

  async createStructure(data: Prisma.HrSalaryStructureUncheckedCreateInput, db: Db) {
    return db.hrSalaryStructure.create({ data });
  },

  async updateStructure(id: string, data: Prisma.HrSalaryStructureUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.hrSalaryStructure.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Payroll runs ----------------------------------------------------------------------------

  async listRuns(branchId: string, query: ListRunsQuery) {
    const where: Prisma.HrPayrollRunWhereInput = { branchId, status: query.status };
    const dir = query.sort?.direction ?? 'desc';
    const [rows, total] = await prisma.$transaction([
      prisma.hrPayrollRun.findMany({ where, orderBy: [{ year: dir }, { month: dir }], ...skipTake(query) }),
      prisma.hrPayrollRun.count({ where }),
    ]);
    return { rows, total };
  },

  async findRun(branchId: string, id: string, db: Db = prisma) {
    return db.hrPayrollRun.findFirst({ where: { branchId, id }, include: { payslips: { orderBy: { staffName: 'asc' } } } });
  },

  async findRunByPeriod(branchId: string, year: number, month: number, db: Db = prisma) {
    return db.hrPayrollRun.findFirst({ where: { branchId, year, month } });
  },

  async createRun(data: Prisma.HrPayrollRunUncheckedCreateInput, db: Db) {
    return db.hrPayrollRun.create({ data });
  },

  async updateRun(id: string, data: Prisma.HrPayrollRunUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.hrPayrollRun.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async replacePayslips(runId: string, payslips: Prisma.HrPayslipCreateManyInput[], db: Db) {
    await db.hrPayslip.deleteMany({ where: { runId } });
    if (payslips.length > 0) await db.hrPayslip.createMany({ data: payslips });
  },

  async findPayslip(branchId: string, id: string, db: Db = prisma) {
    return db.hrPayslip.findFirst({ where: { branchId, id }, include: { run: true } });
  },
};
