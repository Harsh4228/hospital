import type { Prisma, BedType, BedStatus } from '../../database/generated/client.ts';
import { prisma, type Db } from '../../database/client.ts';

export const bedsRepository = {
  // ---- For reports (read-only) ----------------------------------------------

  // Active beds counted by ward and status.
  async countByWardAndStatus(branchId: string) {
    return prisma.$queryRaw<{ wardId: string; wardName: string; status: string; count: bigint }[]>`
      SELECT w.id AS "wardId", w.name AS "wardName", b.status::text AS status, COUNT(*)::bigint AS count
      FROM beds_bed b
      JOIN beds_room r ON r.id = b.room_id
      JOIN beds_ward w ON w.id = r.ward_id
      WHERE b.branch_id = ${branchId}::uuid AND b.is_active
      GROUP BY w.id, w.name, b.status`;
  },

  // ---- Wards & Rooms --------------------------------------------------------

  async listWards(branchId: string, db: Db = prisma) {
    return db.bedsWard.findMany({
      where: { branchId },
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
      include: {
        rooms: {
          orderBy: [{ name: 'asc' }, { code: 'asc' }],
          include: {
            _count: { select: { beds: { where: { isActive: true } } } },
          },
        },
      },
    });
  },

  async findWardById(branchId: string, id: string, db: Db = prisma) {
    return db.bedsWard.findFirst({
      where: { branchId, id },
      include: {
        rooms: {
          include: {
            _count: { select: { beds: { where: { isActive: true } } } },
          },
        },
      },
    });
  },

  async findWardByCode(branchId: string, code: string, db: Db = prisma) {
    return db.bedsWard.findUnique({
      where: { branchId_code: { branchId, code } },
    });
  },

  async createWard(data: Prisma.BedsWardCreateInput, db: Db = prisma) {
    return db.bedsWard.create({ data });
  },

  async updateWard(id: string, data: Prisma.BedsWardUpdateInput, db: Db = prisma) {
    return db.bedsWard.update({ where: { id }, data });
  },

  async findRoomById(branchId: string, id: string, db: Db = prisma) {
    return db.bedsRoom.findFirst({
      where: { branchId, id },
      include: { ward: true },
    });
  },

  async findRoomByCode(wardId: string, code: string, db: Db = prisma) {
    return db.bedsRoom.findUnique({
      where: { wardId_code: { wardId, code } },
    });
  },

  async createRoom(data: Prisma.BedsRoomCreateInput, db: Db = prisma) {
    return db.bedsRoom.create({ data });
  },

  // ---- Beds -----------------------------------------------------------------

  async listBeds(
    branchId: string,
    filter: { wardId?: string; bedType?: BedType; status?: BedStatus; search?: string },
    db: Db = prisma,
  ) {
    const where: Prisma.BedsBedWhereInput = {
      branchId,
      ...(filter.wardId ? { room: { wardId: filter.wardId } } : {}),
      ...(filter.bedType ? { bedType: filter.bedType } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.search
        ? {
            OR: [
              { code: { contains: filter.search, mode: 'insensitive' } },
              { room: { name: { contains: filter.search, mode: 'insensitive' } } },
              { room: { ward: { name: { contains: filter.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    return db.bedsBed.findMany({
      where,
      orderBy: [{ room: { ward: { name: 'asc' } } }, { room: { name: 'asc' } }, { code: 'asc' }],
      include: {
        room: {
          include: { ward: true },
        },
        assignments: {
          where: { to: null },
          take: 1,
        },
      },
    });
  },

  async findBedById(branchId: string, id: string, db: Db = prisma) {
    return db.bedsBed.findFirst({
      where: { branchId, id },
      include: {
        room: {
          include: { ward: true },
        },
        assignments: {
          where: { to: null },
          take: 1,
        },
      },
    });
  },

  async findBedsByIds(branchId: string, ids: string[], db: Db = prisma) {
    if (ids.length === 0) return [];
    return db.bedsBed.findMany({
      where: { branchId, id: { in: ids } },
      include: {
        room: {
          include: { ward: true },
        },
      },
    });
  },

  async findBedByCode(branchId: string, code: string, db: Db = prisma) {
    return db.bedsBed.findUnique({
      where: { branchId_code: { branchId, code } },
    });
  },

  async createBed(data: Prisma.BedsBedCreateInput, db: Db = prisma) {
    return db.bedsBed.create({
      data,
      include: {
        room: { include: { ward: true } },
      },
    });
  },

  async updateBed(id: string, data: Prisma.BedsBedUpdateInput, db: Db = prisma) {
    return db.bedsBed.update({
      where: { id },
      data,
      include: {
        room: { include: { ward: true } },
      },
    });
  },

  async updateBedStatus(id: string, status: BedStatus, notes?: string | null, db: Db = prisma) {
    return db.bedsBed.update({
      where: { id },
      data: {
        status,
        ...(notes !== undefined ? { notes } : {}),
      },
      include: {
        room: { include: { ward: true } },
        assignments: { where: { to: null }, take: 1 },
      },
    });
  },

  // Conditional update for double-assignment safety: only an active bed of this branch that is
  // currently in `expectedStatus` gets `newStatus`. Under concurrency the row lock makes the second
  // desk re-check the status and change nothing. Returns rows changed (1 = done, 0 = someone else won).
  async conditionalUpdateBedStatus(
    branchId: string,
    id: string,
    expectedStatus: BedStatus,
    newStatus: BedStatus,
    db: Db = prisma,
    notes?: string | null,
  ) {
    const result = await db.bedsBed.updateMany({
      where: { id, branchId, status: expectedStatus, isActive: true },
      data: { status: newStatus, version: { increment: 1 }, ...(notes !== undefined ? { notes } : {}) },
    });
    return result.count;
  },

  // ---- Assignments ----------------------------------------------------------

  async createAssignment(data: Prisma.BedsAssignmentCreateInput, db: Db = prisma) {
    return db.bedsAssignment.create({ data });
  },

  async closeActiveAssignment(bedId: string, admissionId: string, toDate: Date, db: Db = prisma) {
    const result = await db.bedsAssignment.updateMany({
      where: { bedId, admissionId, to: null },
      data: { to: toDate, version: { increment: 1 } },
    });
    return result.count;
  },

  async findActiveAssignmentByAdmission(admissionId: string, db: Db = prisma) {
    return db.bedsAssignment.findFirst({
      where: { admissionId, to: null },
      include: {
        bed: {
          include: {
            room: { include: { ward: true } },
          },
        },
      },
    });
  },

  async listAssignmentsForAdmission(admissionId: string, db: Db = prisma) {
    return db.bedsAssignment.findMany({
      where: { admissionId },
      orderBy: { from: 'asc' },
      include: {
        bed: {
          include: {
            room: { include: { ward: true } },
          },
        },
      },
    });
  },

  // ---- Tariffs --------------------------------------------------------------

  async listTariffs(branchId: string, bedType?: BedType, db: Db = prisma) {
    return db.bedsTariff.findMany({
      where: {
        branchId,
        ...(bedType ? { bedType } : {}),
      },
      orderBy: [{ bedType: 'asc' }, { effectiveFrom: 'desc' }],
    });
  },

  async findTariffForBedTypeAndDate(branchId: string, bedType: BedType, date: Date, db: Db = prisma) {
    return db.bedsTariff.findFirst({
      where: {
        branchId,
        bedType,
        effectiveFrom: { lte: date },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
  },

  async createTariff(data: Prisma.BedsTariffCreateInput, db: Db = prisma) {
    return db.bedsTariff.create({ data });
  },

  async closePreviousTariffs(
    branchId: string,
    bedType: BedType,
    beforeDate: Date,
    db: Db = prisma,
  ) {
    const dayBefore = new Date(beforeDate);
    dayBefore.setDate(dayBefore.getDate() - 1);

    return db.bedsTariff.updateMany({
      where: {
        branchId,
        bedType,
        effectiveTo: null,
        effectiveFrom: { lt: beforeDate },
      },
      data: {
        effectiveTo: dayBefore,
      },
    });
  },
};

