import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { orderByFor, skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma, type LabOrderStatus } from '../../database/client.ts';
import type { ListLabOrdersQuery, ListLabPackagesQuery, ListLabTestsQuery } from './lab.schemas.ts';

const packageInclude = {
  tests: { orderBy: { position: 'asc' as const } },
} as const;

// An item with an outside lab that has not come back yet.
const outsourcedPending = { outsourcedAt: { not: null }, outsourceReceivedAt: null } as const;

const testInclude = {
  parameters: {
    orderBy: { position: 'asc' as const },
    include: {
      ranges: {
        orderBy: { minAgeMonths: 'asc' as const },
      },
    },
  },
} as const;

const orderInclude = {
  items: {
    include: {
      sample: true,
      results: {
        orderBy: { enteredAt: 'asc' as const },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  results: {
    orderBy: { enteredAt: 'asc' as const },
  },
} as const;

export const labRepository = {
  // ---- Test Master ---------------------------------------------------------

  async findTestById(branchId: string, id: string, db: Db = prisma) {
    return db.labTest.findFirst({
      where: { id, branchId },
      include: testInclude,
    });
  },

  async findTestsByIds(branchId: string, ids: string[], db: Db = prisma) {
    if (ids.length === 0) return [];
    return db.labTest.findMany({
      where: { branchId, id: { in: ids } },
      include: testInclude,
    });
  },

  async findTestByServiceId(branchId: string, serviceId: string, db: Db = prisma) {
    return db.labTest.findFirst({
      where: { branchId, serviceId },
      include: testInclude,
    });
  },

  async findTestsByServiceIds(branchId: string, serviceIds: string[], db: Db = prisma) {
    if (serviceIds.length === 0) return [];
    return db.labTest.findMany({
      where: { branchId, serviceId: { in: serviceIds } },
      include: testInclude,
    });
  },

  async findParameters(branchId: string, ids: string[], db: Db = prisma) {
    if (ids.length === 0) return [];
    return db.labTestParameter.findMany({
      where: { branchId, id: { in: ids } },
      include: { ranges: true },
    });
  },

  async createTest(data: Prisma.LabTestUncheckedCreateInput, db: Db) {
    return db.labTest.create({
      data,
      include: testInclude,
    });
  },

  async updateTest(id: string, data: Prisma.LabTestUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.labTest.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { ...data, ...bumpVersion },
      include: testInclude,
    });
  },

  // Parameters are matched by name (case-insensitive): a kept parameter is updated in place so the
  // results that point at it stay linked, a new one is created, and a dropped one is deleted. The
  // service refuses to drop a parameter that has results (parametersWithResults).
  async replaceParameters(
    testId: string,
    hospitalId: string,
    branchId: string,
    userId: string,
    parameters: Array<{
      name: string;
      unit?: string | null;
      decimalPlaces: number;
      defaultNormalLow?: number | null;
      defaultNormalHigh?: number | null;
      defaultCriticalLow?: number | null;
      defaultCriticalHigh?: number | null;
      position: number;
      ranges?: Array<{
        gender: string;
        minAgeMonths: number;
        maxAgeMonths: number;
        normalLow?: number | null;
        normalHigh?: number | null;
        criticalLow?: number | null;
        criticalHigh?: number | null;
      }>;
    }>,
    db: Db,
  ) {
    const existing = await db.labTestParameter.findMany({ where: { testId, branchId }, select: { id: true, name: true } });
    const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p.id]));
    const kept = new Set<string>();

    for (const p of parameters) {
      const fields = {
        name: p.name,
        unit: p.unit || null,
        decimalPlaces: p.decimalPlaces,
        defaultNormalLow: p.defaultNormalLow ?? null,
        defaultNormalHigh: p.defaultNormalHigh ?? null,
        defaultCriticalLow: p.defaultCriticalLow ?? null,
        defaultCriticalHigh: p.defaultCriticalHigh ?? null,
        position: p.position,
        updatedBy: userId,
      };
      const ranges = (p.ranges || []).map((r) => ({
        hospitalId,
        branchId,
        gender: r.gender,
        minAgeMonths: r.minAgeMonths,
        maxAgeMonths: r.maxAgeMonths,
        normalLow: r.normalLow ?? null,
        normalHigh: r.normalHigh ?? null,
        criticalLow: r.criticalLow ?? null,
        criticalHigh: r.criticalHigh ?? null,
        createdBy: userId,
        updatedBy: userId,
      }));
      const matchId = byName.get(p.name.trim().toLowerCase());
      if (matchId && !kept.has(matchId)) {
        kept.add(matchId);
        await db.labTestRange.deleteMany({ where: { parameterId: matchId } });
        await db.labTestParameter.update({ where: { id: matchId }, data: { ...fields, ranges: { create: ranges } } });
      } else {
        await db.labTestParameter.create({
          data: { ...fields, hospitalId, branchId, testId, createdBy: userId, ranges: { create: ranges } },
        });
      }
    }

    const dropped = existing.filter((p) => !kept.has(p.id)).map((p) => p.id);
    if (dropped.length > 0) await db.labTestParameter.deleteMany({ where: { id: { in: dropped } } });
  },

  // Names of this test's parameters that already have results and so cannot be removed.
  async parametersWithResults(testId: string, branchId: string, db: Db = prisma) {
    const rows = await db.labTestParameter.findMany({
      where: { testId, branchId, results: { some: {} } },
      select: { name: true },
    });
    return rows.map((r) => r.name);
  },

  async listTests(branchId: string, query: ListLabTestsQuery, matchingServiceIds?: string[]) {
    const where: Prisma.LabTestWhereInput = {
      branchId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.sampleType ? { sampleType: query.sampleType } : {}),
      ...(matchingServiceIds ? { serviceId: { in: matchingServiceIds } } : {}),
    };

    const [rows, total] = await prisma.$transaction([
      prisma.labTest.findMany({
        where,
        include: {
          _count: { select: { parameters: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(query),
      }),
      prisma.labTest.count({ where }),
    ]);

    return { rows, total };
  },

  // ---- Orders --------------------------------------------------------------

  async findOrderById(branchId: string, id: string, db: Db = prisma) {
    return db.labOrder.findFirst({
      where: { id, branchId },
      include: orderInclude,
    });
  },

  async findOrderBySource(branchId: string, source: 'OPD' | 'IPD' | 'WALK_IN', sourceId: string, db: Db = prisma) {
    return db.labOrder.findFirst({ where: { branchId, source, sourceId }, select: { id: true } });
  },

  async createOrder(data: Prisma.LabOrderUncheckedCreateInput, items: Prisma.LabOrderItemUncheckedCreateWithoutOrderInput[], db: Db) {
    return db.labOrder.create({
      data: {
        ...data,
        items: {
          create: items,
        },
      },
      include: orderInclude,
    });
  },

  async updateOrder(id: string, data: Prisma.LabOrderUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.labOrder.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { ...data, ...bumpVersion },
      include: orderInclude,
    });
  },

  async updateOrderItemsStatus(orderId: string, status: LabOrderStatus, db: Db) {
    return db.labOrderItem.updateMany({
      where: { orderId },
      data: { status },
    });
  },

  async setItemsStatus(itemIds: string[], status: LabOrderStatus, db: Db) {
    return db.labOrderItem.updateMany({
      where: { id: { in: itemIds } },
      data: { status },
    });
  },

  async createSample(data: Prisma.LabSampleUncheckedCreateInput, itemIds: string[], db: Db) {
    const sample = await db.labSample.create({ data });
    await db.labOrderItem.updateMany({
      where: { id: { in: itemIds } },
      data: { sampleId: sample.id, status: 'COLLECTED' },
    });
    return sample;
  },

  async createResults(results: Prisma.LabResultUncheckedCreateInput[], db: Db) {
    return db.labResult.createMany({ data: results });
  },

  async findResultById(branchId: string, id: string, db: Db = prisma) {
    return db.labResult.findFirst({
      where: { id, branchId },
      include: { order: true, orderItem: true, parameter: true },
    });
  },

  async createCorrectedResult(data: Prisma.LabResultUncheckedCreateInput, db: Db) {
    return db.labResult.create({ data });
  },

  async listOrders(branchId: string, query: ListLabOrdersQuery, matchingPatientIds?: string[], now: Date = new Date()) {
    const dateFilter: Prisma.DateTimeFilter | undefined =
      query.from || query.to
        ? {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const where: Prisma.LabOrderWhereInput = {
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(matchingPatientIds ? { patientId: { in: matchingPatientIds } } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
      ...(query.search ? { orderNumber: { contains: query.search, mode: 'insensitive' } } : {}),
      ...(query.outsource === 'OUTSOURCED' ? { items: { some: outsourcedPending } } : {}),
      ...(query.outsource === 'OVERDUE' ? { items: { some: { ...outsourcedPending, outsourceExpectedAt: { lt: now } } } } : {}),
    };

    const [rows, total] = await prisma.$transaction([
      prisma.labOrder.findMany({
        where,
        include: {
          items: {
            select: { id: true, status: true, outsourcedAt: true, outsourceReceivedAt: true, outsourceExpectedAt: true },
          },
          results: {
            select: { id: true, flag: true, previousResultId: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(query),
      }),
      prisma.labOrder.count({ where }),
    ]);

    return { rows, total };
  },

  // ---- Outsourced tests ----------------------------------------------------

  async setOutsource(
    itemIds: string[],
    data: Pick<
      Prisma.LabOrderItemUncheckedUpdateManyInput,
      'outsourceLabName' | 'outsourcedAt' | 'outsourcedBy' | 'outsourceExpectedAt' | 'outsourceReference' | 'outsourceReceivedAt' | 'outsourceReceivedBy' | 'updatedBy'
    >,
    db: Db,
  ) {
    return db.labOrderItem.updateMany({ where: { id: { in: itemIds } }, data });
  },

  // ---- Packages / panels ---------------------------------------------------

  async findPackageById(branchId: string, id: string, db: Db = prisma) {
    return db.labPackage.findFirst({ where: { id, branchId }, include: packageInclude });
  },

  async findPackagesByIds(branchId: string, ids: string[], db: Db = prisma) {
    if (ids.length === 0) return [];
    return db.labPackage.findMany({ where: { branchId, id: { in: ids } }, include: packageInclude });
  },

  async findPackageByServiceId(branchId: string, serviceId: string, db: Db = prisma) {
    return db.labPackage.findFirst({ where: { branchId, serviceId }, select: { id: true } });
  },

  async findPackagesByServiceIds(branchId: string, serviceIds: string[], db: Db = prisma) {
    if (serviceIds.length === 0) return [];
    return db.labPackage.findMany({ where: { branchId, serviceId: { in: serviceIds } }, include: packageInclude });
  },

  async createPackage(data: Prisma.LabPackageUncheckedCreateInput, db: Db) {
    return db.labPackage.create({ data, include: packageInclude });
  },

  async updatePackage(id: string, data: Prisma.LabPackageUncheckedUpdateInput, expectedVersion: number | undefined, db: Db) {
    return db.labPackage.update({
      where: { id, ...versionWhere(expectedVersion) },
      data: { ...data, ...bumpVersion },
      include: packageInclude,
    });
  },

  // The package's tests in the given order. Order items copy the test, so nothing points at these rows.
  async replacePackageTests(packageId: string, hospitalId: string, branchId: string, userId: string, testIds: string[], db: Db) {
    await db.labPackageTest.deleteMany({ where: { packageId } });
    await db.labPackageTest.createMany({
      data: testIds.map((testId, position) => ({ hospitalId, branchId, packageId, testId, position, createdBy: userId, updatedBy: userId })),
    });
  },

  async listPackages(branchId: string, query: ListLabPackagesQuery, matchingServiceIds?: string[]) {
    const where: Prisma.LabPackageWhereInput = {
      branchId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(matchingServiceIds ? { serviceId: { in: matchingServiceIds } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.labPackage.findMany({ where, include: packageInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.labPackage.count({ where }),
    ]);
    return { rows, total };
  },
};
