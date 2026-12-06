import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListDietTypesQuery } from './diet.schemas.ts';

const orderInclude = { dietType: { select: { id: true, name: true } } } as const satisfies Prisma.DietOrderInclude;
export type OrderWithType = Prisma.DietOrderGetPayload<{ include: typeof orderInclude }>;

export const dietRepository = {
  // Serialises diet orders of one admission, so two wards cannot both leave an active order.
  async lockAdmission(admissionId: string, db: Db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`diet:admission:${admissionId}`}))`;
  },

  // ---- Types -----------------------------------------------------------------------------------

  async listTypes(branchId: string, query: ListDietTypesQuery) {
    const where: Prisma.DietTypeWhereInput = { branchId };
    if (!query.includeInactive) where.isActive = true;
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [rows, total] = await prisma.$transaction([
      prisma.dietType.findMany({
        where,
        orderBy: orderByFor<string, Prisma.DietTypeOrderByWithRelationInput>(query.sort, { name: (d) => ({ name: d }), createdAt: (d) => ({ createdAt: d }) }, [{ name: 'asc' }, { id: 'asc' }]),
        ...skipTake(query),
      }),
      prisma.dietType.count({ where }),
    ]);
    return { rows, total };
  },

  async findType(branchId: string, id: string, db: Db = prisma) {
    return db.dietType.findFirst({ where: { branchId, id } });
  },

  async findTypeByName(branchId: string, name: string, db: Db = prisma) {
    return db.dietType.findFirst({ where: { branchId, name: { equals: name, mode: 'insensitive' } } });
  },

  async createType(data: Prisma.DietTypeUncheckedCreateInput, db: Db) {
    return db.dietType.create({ data });
  },

  async updateType(id: string, data: Prisma.DietTypeUncheckedUpdateInput, expectedVersion: number, db: Db) {
    return db.dietType.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Orders ----------------------------------------------------------------------------------

  async ordersForAdmission(branchId: string, admissionId: string, db: Db = prisma) {
    return db.dietOrder.findMany({ where: { branchId, admissionId }, include: orderInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  },

  async findOrder(branchId: string, id: string, db: Db = prisma) {
    return db.dietOrder.findFirst({ where: { branchId, id }, include: orderInclude });
  },

  async findActiveOrder(branchId: string, admissionId: string, db: Db = prisma) {
    return db.dietOrder.findFirst({ where: { branchId, admissionId, status: 'ACTIVE' }, include: orderInclude });
  },

  async createOrder(data: Prisma.DietOrderUncheckedCreateInput, db: Db) {
    return db.dietOrder.create({ data, include: orderInclude });
  },

  async endOrder(id: string, data: Prisma.DietOrderUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.dietOrder.update({ where: { id, status: 'ACTIVE', ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: orderInclude });
  },

  // Active orders whose span touches [start, end).
  async activeOrdersBetween(branchId: string, start: Date, end: Date) {
    return prisma.dietOrder.findMany({
      where: { branchId, status: 'ACTIVE', startAt: { lt: end }, OR: [{ endAt: null }, { endAt: { gt: start } }] },
      include: orderInclude,
      orderBy: [{ createdAt: 'asc' }],
    });
  },

  // ---- Servings --------------------------------------------------------------------------------

  async servingsOn(branchId: string, mealDate: Date) {
    return prisma.dietServing.findMany({ where: { branchId, mealDate } });
  },

  async findServing(admissionId: string, mealDate: Date, meal: Prisma.DietServingUncheckedCreateInput['meal'], db: Db = prisma) {
    return db.dietServing.findUnique({ where: { admissionId_mealDate_meal: { admissionId, mealDate, meal } } });
  },

  async createServing(data: Prisma.DietServingUncheckedCreateInput, db: Db) {
    return db.dietServing.create({ data });
  },

  // ---- Merges ----------------------------------------------------------------------------------

  async repointPatient(fromId: string, toId: string, db: Db) {
    await db.dietOrder.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
    await db.dietServing.updateMany({ where: { patientId: fromId }, data: { patientId: toId } });
  },
};
