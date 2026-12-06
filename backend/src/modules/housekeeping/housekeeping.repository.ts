import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { HousekeepingCleaningType } from '../../database/generated/client.ts';
import { ACTIVE_STATUSES, type ListRequestsQuery } from './housekeeping.schemas.ts';

export const housekeepingRepository = {
  async createRequest(data: Prisma.HousekeepingRequestUncheckedCreateInput, db: Db) {
    return db.housekeepingRequest.create({ data });
  },

  async findRequest(branchId: string, id: string, db: Db = prisma) {
    return db.housekeepingRequest.findFirst({ where: { branchId, id } });
  },

  // The request still on the board for a bed, if any.
  async findActiveForBed(branchId: string, bedId: string, db: Db = prisma) {
    return db.housekeepingRequest.findFirst({ where: { branchId, bedId, status: { in: [...ACTIVE_STATUSES] } } });
  },

  async updateRequest(id: string, data: Prisma.HousekeepingRequestUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.housekeepingRequest.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listRequests(branchId: string, query: ListRequestsQuery) {
    const where: Prisma.HousekeepingRequestWhereInput = {
      branchId,
      status: query.status ?? (query.active ? { in: [...ACTIVE_STATUSES] } : undefined),
      cleaningType: query.cleaningType,
      priority: query.priority,
      bedId: query.bedId,
    };
    if (query.search) {
      where.OR = [{ area: { contains: query.search, mode: 'insensitive' } }, { bedCode: { contains: query.search, mode: 'insensitive' } }];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.housekeepingRequest.findMany({
        where,
        orderBy: orderByFor<string, Prisma.HousekeepingRequestOrderByWithRelationInput>(
          query.sort,
          {
            createdAt: (d) => ({ createdAt: d }),
            priority: (d) => ({ priority: d }),
            verifiedAt: (d) => ({ verifiedAt: { sort: d, nulls: 'last' } }),
          },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.housekeepingRequest.count({ where }),
    ]);
    return { rows, total };
  },

  // Everything on the board, oldest first.
  async listActive(branchId: string) {
    return prisma.housekeepingRequest.findMany({ where: { branchId, status: { in: [...ACTIVE_STATUSES] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 500 });
  },

  async listVerifiedSince(branchId: string, since: Date) {
    return prisma.housekeepingRequest.findMany({ where: { branchId, status: 'VERIFIED', verifiedAt: { gte: since } }, select: { createdAt: true, verifiedAt: true } });
  },

  // ---- Checklist templates ---------------------------------------------------------------------

  async listTemplates(branchId: string, db: Db = prisma) {
    return db.housekeepingChecklistTemplate.findMany({ where: { branchId } });
  },

  async findTemplate(branchId: string, cleaningType: HousekeepingCleaningType, db: Db = prisma) {
    return db.housekeepingChecklistTemplate.findFirst({ where: { branchId, cleaningType } });
  },

  async createTemplate(data: Prisma.HousekeepingChecklistTemplateUncheckedCreateInput, db: Db) {
    return db.housekeepingChecklistTemplate.create({ data });
  },

  async updateTemplate(id: string, data: Prisma.HousekeepingChecklistTemplateUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.housekeepingChecklistTemplate.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },
};
