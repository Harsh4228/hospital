import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import { ACTIVE_TRIP_STATUSES, type ListCrewQuery, type ListTripsQuery, type ListVehiclesQuery } from './ambulance.schemas.ts';

const tripInclude = {
  vehicle: { select: { id: true, registrationNo: true, vehicleType: true } },
  driver: { select: { id: true, fullName: true, phone: true } },
  attendant: { select: { id: true, fullName: true, phone: true } },
} as const satisfies Prisma.AmbulanceTripInclude;

export type TripWithCrew = Prisma.AmbulanceTripGetPayload<{ include: typeof tripInclude }>;

export const ambulanceRepository = {
  // ---- Vehicles --------------------------------------------------------------------------------

  async createVehicle(data: Prisma.AmbulanceVehicleUncheckedCreateInput, db: Db) {
    return db.ambulanceVehicle.create({ data });
  },

  async findVehicle(branchId: string, id: string, db: Db = prisma) {
    return db.ambulanceVehicle.findFirst({ where: { branchId, id } });
  },

  async findVehicleByRegistration(branchId: string, registrationNo: string, db: Db = prisma) {
    return db.ambulanceVehicle.findFirst({ where: { branchId, registrationNo } });
  },

  async updateVehicle(id: string, data: Prisma.AmbulanceVehicleUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.ambulanceVehicle.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Moves a vehicle from one status to another. 0 when it was not in that status (someone else
  // dispatched it first).
  async moveVehicle(id: string, from: 'AVAILABLE' | 'ON_TRIP', data: Prisma.AmbulanceVehicleUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.ambulanceVehicle.updateMany({ where: { id, status: from }, data: { ...data, ...bumpVersion } });
    return count;
  },

  async listVehicles(branchId: string, query: ListVehiclesQuery) {
    const where: Prisma.AmbulanceVehicleWhereInput = { branchId, status: query.status, isActive: query.isActive };
    if (query.search) where.registrationNo = { contains: query.search.replace(/[\s-]/g, ''), mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.ambulanceVehicle.findMany({
        where,
        orderBy: orderByFor<string, Prisma.AmbulanceVehicleOrderByWithRelationInput>(
          query.sort,
          { registrationNo: (d) => ({ registrationNo: d }), vehicleType: (d) => ({ vehicleType: d }), status: (d) => ({ status: d }) },
          [{ registrationNo: 'asc' }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.ambulanceVehicle.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Crew ------------------------------------------------------------------------------------

  async createCrew(data: Prisma.AmbulanceCrewUncheckedCreateInput, db: Db) {
    return db.ambulanceCrew.create({ data });
  },

  async findCrew(branchId: string, id: string, db: Db = prisma) {
    return db.ambulanceCrew.findFirst({ where: { branchId, id } });
  },

  async findCrewByStaff(branchId: string, staffId: string, db: Db = prisma) {
    return db.ambulanceCrew.findFirst({ where: { branchId, staffId } });
  },

  async updateCrew(id: string, data: Prisma.AmbulanceCrewUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.ambulanceCrew.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listCrew(branchId: string, query: ListCrewQuery) {
    const where: Prisma.AmbulanceCrewWhereInput = { branchId, role: query.role, isActive: query.isActive };
    if (query.search) {
      where.OR = [{ fullName: { contains: query.search, mode: 'insensitive' } }, ...(/^\d{4,}$/.test(query.search) ? [{ phone: { contains: query.search } }] : [])];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.ambulanceCrew.findMany({
        where,
        orderBy: orderByFor<string, Prisma.AmbulanceCrewOrderByWithRelationInput>(query.sort, { fullName: (d) => ({ fullName: d }), role: (d) => ({ role: d }) }, [{ fullName: 'asc' }, { id: 'asc' }]),
        ...skipTake(query),
      }),
      prisma.ambulanceCrew.count({ where }),
    ]);
    return { rows, total };
  },

  // Crew members on a trip that is not finished, other than this one.
  async crewBusy(crewIds: string[], exceptTripId: string, db: Db) {
    return db.ambulanceTrip.findFirst({
      where: { id: { not: exceptTripId }, status: { in: ['DISPATCHED', 'PATIENT_PICKED'] }, OR: [{ driverId: { in: crewIds } }, { attendantId: { in: crewIds } }] },
      select: { tripNumber: true },
    });
  },

  // ---- Trips -----------------------------------------------------------------------------------

  async createTrip(data: Prisma.AmbulanceTripUncheckedCreateInput, db: Db) {
    return db.ambulanceTrip.create({ data, include: tripInclude });
  },

  async findTrip(branchId: string, id: string, db: Db = prisma): Promise<TripWithCrew | null> {
    return db.ambulanceTrip.findFirst({ where: { branchId, id }, include: tripInclude });
  },

  async updateTrip(id: string, data: Prisma.AmbulanceTripUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.ambulanceTrip.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: tripInclude });
  },

  async listTrips(branchId: string, query: ListTripsQuery, patientIds: string[] | null) {
    const where: Prisma.AmbulanceTripWhereInput = {
      branchId,
      status: query.active ? { in: [...ACTIVE_TRIP_STATUSES] } : query.status,
      patientId: query.patientId,
    };
    if (query.search) {
      where.OR = [
        { tripNumber: { contains: query.search, mode: 'insensitive' } },
        { callerName: { contains: query.search, mode: 'insensitive' } },
        { patientName: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.ambulanceTrip.findMany({
        where,
        include: tripInclude,
        orderBy: orderByFor<string, Prisma.AmbulanceTripOrderByWithRelationInput>(
          query.sort,
          { requestedAt: (d) => ({ requestedAt: d }), tripNumber: (d) => ({ tripNumber: d }) },
          [{ requestedAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.ambulanceTrip.count({ where }),
    ]);
    return { rows, total };
  },

  // Vehicle counts by status, for the dispatch board.
  async vehicleBoard(branchId: string) {
    return prisma.ambulanceVehicle.findMany({ where: { branchId, isActive: true }, orderBy: [{ registrationNo: 'asc' }] });
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.ambulanceTrip.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
