import { skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';

const withServices = { services: { orderBy: { name: 'asc' } } } as const;

export const packagesRepository = {
  async listPackages(branchId: string, query: { page: number; pageSize: number; search?: string; active?: boolean }) {
    const where: Prisma.BillingPackageWhereInput = {
      branchId,
      isActive: query.active,
      ...(query.search ? { OR: [{ code: { contains: query.search, mode: 'insensitive' } }, { name: { contains: query.search, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.billingPackage.findMany({ where, include: withServices, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], ...skipTake(query) }),
      prisma.billingPackage.count({ where }),
    ]);
    return { rows, total };
  },

  async findPackage(branchId: string, id: string, db: Db = prisma) {
    return db.billingPackage.findFirst({ where: { branchId, id }, include: withServices });
  },

  async findPackageByCode(branchId: string, code: string, db: Db = prisma) {
    return db.billingPackage.findFirst({ where: { branchId, code } });
  },

  async createPackage(data: Prisma.BillingPackageUncheckedCreateInput, db: Db) {
    return db.billingPackage.create({ data, include: withServices });
  },

  async updatePackage(id: string, data: Prisma.BillingPackageUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.billingPackage.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: withServices });
  },

  async replaceServices(packageId: string, services: Prisma.BillingPackageServiceCreateManyInput[], db: Db) {
    await db.billingPackageService.deleteMany({ where: { packageId } });
    if (services.length > 0) await db.billingPackageService.createMany({ data: services });
  },

  // The patient's newest draft bill of this source (an IPD running bill, or an open OPD bill).
  async findOpenDraft(branchId: string, patientId: string, source: 'IPD' | 'OPD', db: Db = prisma) {
    return db.billingBill.findFirst({ where: { branchId, patientId, source, status: 'DRAFT' }, orderBy: { createdAt: 'desc' }, select: { id: true } });
  },
};
