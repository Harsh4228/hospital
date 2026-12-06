import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { DueQuery, ListAssetsQuery, ListBreakdownsQuery } from './assets.schemas.ts';

const assetRef = { select: { id: true, assetTag: true, name: true, status: true, departmentId: true } } as const;

export const assetsRepository = {
  // ---- Assets ----------------------------------------------------------------------------------

  async createAsset(data: Prisma.AssetsAssetUncheckedCreateInput, db: Db) {
    return db.assetsAsset.create({ data });
  },

  async findAsset(branchId: string, id: string, db: Db = prisma) {
    return db.assetsAsset.findFirst({ where: { branchId, id } });
  },

  async updateAsset(id: string, data: Prisma.AssetsAssetUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.assetsAsset.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async listAssets(branchId: string, query: ListAssetsQuery) {
    const where: Prisma.AssetsAssetWhereInput = { branchId, status: query.status, category: query.category, departmentId: query.departmentId };
    if (query.search) {
      where.OR = [
        { assetTag: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
        { serialNumber: { contains: query.search, mode: 'insensitive' } },
        { model: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.assetsAsset.findMany({
        where,
        orderBy: orderByFor<string, Prisma.AssetsAssetOrderByWithRelationInput>(
          query.sort,
          {
            assetTag: (d) => ({ assetTag: d }),
            name: (d) => ({ name: d }),
            purchaseDate: (d) => ({ purchaseDate: { sort: d, nulls: 'last' } }),
            createdAt: (d) => ({ createdAt: d }),
          },
          [{ createdAt: 'desc' }, { id: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.assetsAsset.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- PM schedules and visits -----------------------------------------------------------------

  async createSchedule(data: Prisma.AssetsPmScheduleUncheckedCreateInput, db: Db) {
    return db.assetsPmSchedule.create({ data });
  },

  async findSchedule(branchId: string, id: string, db: Db = prisma) {
    return db.assetsPmSchedule.findFirst({ where: { branchId, id }, include: { asset: assetRef } });
  },

  async updateSchedule(id: string, data: Prisma.AssetsPmScheduleUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.assetsPmSchedule.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: { asset: assetRef } });
  },

  async listSchedulesOfAsset(assetId: string) {
    return prisma.assetsPmSchedule.findMany({ where: { assetId }, include: { asset: assetRef }, orderBy: [{ isActive: 'desc' }, { nextDueOn: 'asc' }] });
  },

  // Active schedules due on or before a day, of assets not condemned; most overdue first.
  async listDue(branchId: string, dueBy: Date, query: DueQuery) {
    const where: Prisma.AssetsPmScheduleWhereInput = { branchId, isActive: true, nextDueOn: { lte: dueBy }, asset: { status: { not: 'CONDEMNED' } } };
    if (query.search) {
      where.asset = { status: { not: 'CONDEMNED' }, OR: [{ assetTag: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }] };
    }
    const [rows, total] = await prisma.$transaction([
      prisma.assetsPmSchedule.findMany({ where, include: { asset: assetRef }, orderBy: [{ nextDueOn: 'asc' }, { id: 'asc' }], ...skipTake(query) }),
      prisma.assetsPmSchedule.count({ where }),
    ]);
    return { rows, total };
  },

  async createVisit(data: Prisma.AssetsPmVisitUncheckedCreateInput, db: Db) {
    return db.assetsPmVisit.create({ data });
  },

  async listVisitsOfAsset(assetId: string) {
    return prisma.assetsPmVisit.findMany({ where: { assetId }, orderBy: [{ doneOn: 'desc' }, { createdAt: 'desc' }], take: 50 });
  },

  // ---- Breakdowns ------------------------------------------------------------------------------

  async createBreakdown(data: Prisma.AssetsBreakdownUncheckedCreateInput, db: Db) {
    return db.assetsBreakdown.create({ data, include: { asset: assetRef } });
  },

  async findBreakdown(branchId: string, id: string, db: Db = prisma) {
    return db.assetsBreakdown.findFirst({ where: { branchId, id }, include: { asset: assetRef } });
  },

  async updateBreakdown(id: string, data: Prisma.AssetsBreakdownUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.assetsBreakdown.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: { asset: assetRef } });
  },

  async countUnresolved(assetId: string, db: Db) {
    return db.assetsBreakdown.count({ where: { assetId, status: { not: 'RESOLVED' } } });
  },

  async listBreakdowns(branchId: string, query: ListBreakdownsQuery) {
    const where: Prisma.AssetsBreakdownWhereInput = {
      branchId,
      assetId: query.assetId,
      status: query.unresolved ? { not: 'RESOLVED' } : query.status,
    };
    if (query.search) {
      where.OR = [
        { description: { contains: query.search, mode: 'insensitive' } },
        { asset: { OR: [{ assetTag: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }] } },
      ];
    }
    const [rows, total] = await prisma.$transaction([
      prisma.assetsBreakdown.findMany({
        where,
        include: { asset: assetRef },
        orderBy: orderByFor<string, Prisma.AssetsBreakdownOrderByWithRelationInput>(query.sort, { reportedAt: (d) => ({ reportedAt: d }) }, [{ reportedAt: 'desc' }, { id: 'desc' }]),
        ...skipTake(query),
      }),
      prisma.assetsBreakdown.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Calibration -----------------------------------------------------------------------------

  async createCalibration(data: Prisma.AssetsCalibrationUncheckedCreateInput, db: Db) {
    return db.assetsCalibration.create({ data });
  },

  async findCalibration(assetId: string, id: string, db: Db = prisma) {
    return db.assetsCalibration.findFirst({ where: { assetId, id } });
  },

  async listCalibrationsOfAsset(assetId: string) {
    return prisma.assetsCalibration.findMany({ where: { assetId }, orderBy: [{ calibratedOn: 'desc' }, { createdAt: 'desc' }] });
  },
};
