import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { BloodGroup, Component, ListDonationsQuery, ListDonorsQuery, ListRequestsQuery, ListUnitsQuery } from './bloodbank.schemas.ts';

const requestInclude = {
  crossmatches: { orderBy: { testedAt: 'desc' }, include: { unit: { select: { bagNumber: true, bloodGroup: true, component: true } } } },
  units: { orderBy: { issuedAt: 'asc' } },
  reactions: { orderBy: { occurredAt: 'asc' }, include: { unit: { select: { bagNumber: true } } } },
} as const satisfies Prisma.BloodbankRequestInclude;

export type RequestWithDetail = Prisma.BloodbankRequestGetPayload<{ include: typeof requestInclude }>;

export const bloodbankRepository = {
  // Serialises donations of one donor, so two desks cannot both bleed the same donor.
  async lockDonor(donorId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bloodbank:donor:${donorId}`}))`;
  },

  // ---- Donors ----------------------------------------------------------------------------------

  async createDonor(data: Prisma.BloodbankDonorUncheckedCreateInput, db: Db) {
    return db.bloodbankDonor.create({ data });
  },

  async findDonor(branchId: string, id: string, db: Db = prisma) {
    return db.bloodbankDonor.findFirst({ where: { branchId, id } });
  },

  async findDonorByPhone(branchId: string, phoneLast10: string, db: Db = prisma) {
    return db.bloodbankDonor.findFirst({ where: { branchId, phone: { endsWith: phoneLast10 } } });
  },

  async updateDonor(id: string, data: Prisma.BloodbankDonorUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.bloodbankDonor.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listDonors(branchId: string, query: ListDonorsQuery, eligibility: { lastDonationBefore: Date; today: Date; bornAfter: Date; bornBefore: Date } | null) {
    const where: Prisma.BloodbankDonorWhereInput = { branchId, bloodGroup: query.bloodGroup };
    const and: Prisma.BloodbankDonorWhereInput[] = [];
    if (query.search) {
      and.push({
        OR: [
          { fullName: { contains: query.search, mode: 'insensitive' } },
          { donorNumber: { contains: query.search, mode: 'insensitive' } },
          ...(/^\d{4,}$/.test(query.search) ? [{ phone: { contains: query.search } }] : []),
        ],
      });
    }
    if (eligibility) {
      and.push(
        { isActive: true },
        { dateOfBirth: { gt: eligibility.bornAfter, lte: eligibility.bornBefore } },
        { OR: [{ lastDonationAt: null }, { lastDonationAt: { lte: eligibility.lastDonationBefore } }] },
        { OR: [{ deferredUntil: null }, { deferredUntil: { lt: eligibility.today } }] },
      );
    }
    if (and.length > 0) where.AND = and;
    const [rows, total] = await prisma.$transaction([
      prisma.bloodbankDonor.findMany({
        where,
        orderBy: orderByFor<string, Prisma.BloodbankDonorOrderByWithRelationInput>(
          query.sort,
          {
            fullName: (d) => ({ fullName: d }),
            donorNumber: (d) => ({ donorNumber: d }),
            lastDonationAt: (d) => ({ lastDonationAt: { sort: d, nulls: 'first' } }),
            createdAt: (d) => ({ createdAt: d }),
          },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.bloodbankDonor.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Donations -------------------------------------------------------------------------------

  async createDonation(data: Prisma.BloodbankDonationUncheckedCreateInput, db: Db) {
    return db.bloodbankDonation.create({ data, include: { units: true } });
  },

  async findDonation(branchId: string, id: string, db: Db = prisma) {
    return db.bloodbankDonation.findFirst({ where: { branchId, id }, include: { units: { orderBy: { bagNumber: 'asc' } }, donor: true } });
  },

  async updateDonation(id: string, data: Prisma.BloodbankDonationUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.bloodbankDonation.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listDonations(branchId: string, query: ListDonationsQuery) {
    const where: Prisma.BloodbankDonationWhereInput = { branchId, screeningStatus: query.screeningStatus, donorId: query.donorId };
    if (query.search) {
      where.donor = { OR: [{ fullName: { contains: query.search, mode: 'insensitive' } }, { donorNumber: { contains: query.search, mode: 'insensitive' } }] };
    }
    const [rows, total] = await prisma.$transaction([
      prisma.bloodbankDonation.findMany({
        where,
        include: { units: { orderBy: { bagNumber: 'asc' } }, donor: true },
        orderBy: orderByFor<string, Prisma.BloodbankDonationOrderByWithRelationInput>(query.sort, { donatedAt: (d) => ({ donatedAt: d }) }, [{ donatedAt: 'desc' }, { id: 'desc' }]),
        ...skipTake(query),
      }),
      prisma.bloodbankDonation.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Units -----------------------------------------------------------------------------------

  // Moves every unit of a donation still in quarantine to the given status.
  async releaseDonationUnits(donationId: string, data: Prisma.BloodbankUnitUncheckedUpdateManyInput, db: Db) {
    await db.bloodbankUnit.updateMany({ where: { donationId, status: 'QUARANTINE' }, data: { ...data, ...bumpVersion } });
  },

  async findUnit(branchId: string, id: string, db: Db = prisma) {
    return db.bloodbankUnit.findFirst({ where: { branchId, id } });
  },

  async updateUnit(id: string, data: Prisma.BloodbankUnitUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.bloodbankUnit.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Takes an available unit for issue. 0 when someone else took it first.
  async claimUnit(id: string, data: Prisma.BloodbankUnitUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.bloodbankUnit.updateMany({ where: { id, status: 'AVAILABLE' }, data: { ...data, status: 'ISSUED', ...bumpVersion } });
    return count;
  },

  async listUnits(
    branchId: string,
    query: ListUnitsQuery,
    now: Date,
    nearExpiryBefore: Date | null,
    match: { component: Component; groups: readonly BloodGroup[] } | null,
  ) {
    const where: Prisma.BloodbankUnitWhereInput = {
      branchId,
      status: query.status,
      bloodGroup: match ? { in: [...match.groups] } : query.bloodGroup,
      component: match ? match.component : query.component,
    };
    if (match) Object.assign(where, { status: 'AVAILABLE', expiresAt: { gt: now } });
    else if (nearExpiryBefore) where.expiresAt = { lte: nearExpiryBefore };
    if (query.search) where.bagNumber = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.bloodbankUnit.findMany({
        where,
        orderBy: orderByFor<string, Prisma.BloodbankUnitOrderByWithRelationInput>(
          query.sort,
          { expiresAt: (d) => ({ expiresAt: d }), bagNumber: (d) => ({ bagNumber: d }), collectedAt: (d) => ({ collectedAt: d }) },
          // First expiry first: the bag to use next is on top.
          [{ expiresAt: 'asc' }, { id: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.bloodbankUnit.count({ where }),
    ]);
    return { rows, total };
  },

  // Stock by group and component, for the overview.
  async stockCounts(branchId: string) {
    return prisma.bloodbankUnit.findMany({
      where: { branchId, status: { in: ['AVAILABLE', 'QUARANTINE'] } },
      select: { bloodGroup: true, component: true, status: true, expiresAt: true },
    });
  },

  // ---- Requests --------------------------------------------------------------------------------

  async createRequest(data: Prisma.BloodbankRequestUncheckedCreateInput, db: Db) {
    return db.bloodbankRequest.create({ data, include: requestInclude });
  },

  async findRequest(branchId: string, id: string, db: Db = prisma): Promise<RequestWithDetail | null> {
    return db.bloodbankRequest.findFirst({ where: { branchId, id }, include: requestInclude });
  },

  async updateRequest(id: string, data: Prisma.BloodbankRequestUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.bloodbankRequest.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: requestInclude });
  },

  async listRequests(branchId: string, query: ListRequestsQuery, patientIds: string[] | null) {
    const where: Prisma.BloodbankRequestWhereInput = { branchId, status: query.status, urgency: query.urgency, patientId: query.patientId };
    if (query.search) {
      where.OR = [
        { requestNumber: { contains: query.search, mode: 'insensitive' } },
        ...(patientIds && patientIds.length > 0 ? [{ patientId: { in: patientIds } }] : []),
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.bloodbankRequest.findMany({
        where,
        include: requestInclude,
        orderBy: orderByFor<string, Prisma.BloodbankRequestOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), requestNumber: (d) => ({ requestNumber: d }), urgency: (d) => ({ urgency: d }) },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.bloodbankRequest.count({ where }),
    ]);
    return { rows, total };
  },

  async countOpenRequests(branchId: string) {
    return prisma.bloodbankRequest.count({ where: { branchId, status: 'OPEN' } });
  },

  // ---- Cross-match and reactions ---------------------------------------------------------------

  async createCrossmatch(data: Prisma.BloodbankCrossmatchUncheckedCreateInput, db: Db) {
    return db.bloodbankCrossmatch.create({ data });
  },

  // The newest cross-match of a unit against a request; it decides whether the unit may be issued.
  async latestCrossmatch(requestId: string, unitId: string, db: Db) {
    return db.bloodbankCrossmatch.findFirst({ where: { requestId, unitId }, orderBy: [{ testedAt: 'desc' }, { createdAt: 'desc' }] });
  },

  async createReaction(data: Prisma.BloodbankReactionUncheckedCreateInput, db: Db) {
    return db.bloodbankReaction.create({ data });
  },

  // ---- Patient merge ---------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.bloodbankRequest.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.bloodbankCrossmatch.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.bloodbankReaction.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.bloodbankUnit.updateMany({ where: { issuedToPatientId: fromId }, data: { issuedToPatientId: toId } });
  },
};
