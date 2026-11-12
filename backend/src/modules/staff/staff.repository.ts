import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListStaffQuery } from './staff.schemas.ts';

export const staffRepository = {
  async list(hospitalId: string, query: ListStaffQuery) {
    const where: Prisma.StaffMemberWhereInput = {
      hospitalId,
      staffType: query.staffType,
      departmentId: query.departmentId,
      isActive: query.isActive,
      userId: query.userId,
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { staffCode: { contains: query.search, mode: 'insensitive' } },
              { specialty: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search.replace(/\D/g, '') || query.search } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.staffMember.findMany({
        where,
        orderBy: orderByFor<string, Prisma.StaffMemberOrderByWithRelationInput>(
          query.sort,
          {
            fullName: (d) => ({ fullName: d }),
            staffCode: (d) => ({ staffCode: { sort: d, nulls: 'last' } }),
            staffType: (d) => ({ staffType: d }),
          },
          [{ fullName: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.staffMember.count({ where }),
    ]);
    return { rows, total };
  },

  async find(hospitalId: string, id: string, db: Db = prisma) {
    return db.staffMember.findFirst({ where: { id, hospitalId } });
  },

  async findWithDetails(hospitalId: string, id: string, fromDate: Date) {
    return prisma.staffMember.findFirst({
      where: { id, hospitalId },
      include: {
        fees: { orderBy: { visitType: 'asc' } },
        schedules: { orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }] },
        leaves: { where: { deletedAt: null, endDate: { gte: fromDate } }, orderBy: { startDate: 'asc' } },
      },
    });
  },

  // Doctors with their sessions on one weekday and any leave covering the date (appointments).
  async doctorsOn(hospitalId: string, date: Date, dayOfWeek: number, filter: { id?: string; departmentId?: string }, db: Db = prisma) {
    return db.staffMember.findMany({
      where: { hospitalId, staffType: 'DOCTOR', isActive: true, id: filter.id, departmentId: filter.departmentId },
      include: {
        schedules: { where: { dayOfWeek }, orderBy: { startMinute: 'asc' } },
        leaves: { where: { deletedAt: null, startDate: { lte: date }, endDate: { gte: date } }, take: 1 },
      },
      orderBy: { fullName: 'asc' },
    });
  },

  async findFee(staffId: string, visitType: string, db: Db = prisma) {
    return db.staffConsultationFee.findFirst({ where: { staffId, visitType: visitType as 'NEW' | 'FOLLOW_UP' } });
  },

  async findNames(hospitalId: string, ids: string[]) {
    return prisma.staffMember.findMany({ where: { hospitalId, id: { in: ids } }, select: { id: true, fullName: true, departmentId: true } });
  },

  async findUserId(hospitalId: string, id: string, db: Db = prisma) {
    return (await db.staffMember.findFirst({ where: { hospitalId, id }, select: { userId: true } }))?.userId ?? null;
  },

  async findByUserId(hospitalId: string, userId: string, db: Db = prisma) {
    return db.staffMember.findFirst({ where: { hospitalId, userId } });
  },

  async create(data: Prisma.StaffMemberUncheckedCreateInput, db: Db = prisma) {
    return db.staffMember.create({ data });
  },

  async update(id: string, data: Prisma.StaffMemberUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.staffMember.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Fees ----

  async listFees(staffId: string, db: Db = prisma) {
    return db.staffConsultationFee.findMany({ where: { staffId } });
  },

  async replaceFees(staffId: string, fees: Prisma.StaffConsultationFeeUncheckedCreateInput[], db: Db) {
    await db.staffConsultationFee.deleteMany({ where: { staffId } });
    if (fees.length > 0) await db.staffConsultationFee.createMany({ data: fees });
  },

  // ---- Schedule ----

  async listSchedule(staffId: string, db: Db = prisma) {
    return db.staffSchedule.findMany({ where: { staffId }, orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }] });
  },

  async replaceSchedule(staffId: string, sessions: Prisma.StaffScheduleUncheckedCreateInput[], db: Db) {
    await db.staffSchedule.deleteMany({ where: { staffId } });
    if (sessions.length > 0) await db.staffSchedule.createMany({ data: sessions });
  },

  // ---- Leave ----

  async findOverlappingLeave(staffId: string, startDate: Date, endDate: Date, db: Db = prisma) {
    return db.staffLeave.findFirst({ where: { staffId, deletedAt: null, startDate: { lte: endDate }, endDate: { gte: startDate } } });
  },

  async findLeave(staffId: string, id: string, db: Db = prisma) {
    return db.staffLeave.findFirst({ where: { id, staffId, deletedAt: null } });
  },

  async createLeave(data: Prisma.StaffLeaveUncheckedCreateInput, db: Db = prisma) {
    return db.staffLeave.create({ data });
  },

  async updateLeave(id: string, data: Prisma.StaffLeaveUncheckedUpdateInput, db: Db) {
    return db.staffLeave.update({ where: { id }, data });
  },
};
