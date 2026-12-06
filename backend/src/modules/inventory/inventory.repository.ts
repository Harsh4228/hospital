import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, Prisma, type Db } from '../../database/client.ts';
import type { ListBatchesQuery, ListIndentsQuery, ListItemsQuery, ListLocationsQuery, ListPurchasesQuery, ListSuppliersQuery } from './inventory.schemas.ts';

const itemSummary = { id: true, code: true, name: true, unit: true, quantityOnHand: true, reorderLevel: true } as const;
const itemRelations = { location: { select: { id: true, name: true } }, preferredSupplier: { select: { id: true, name: true } } } as const;
// Removed items keep their history but leave every list and every new transaction.
const present = { deletedAt: null } as const;

export const inventoryRepository = {
  // ---- Items ----

  async listItems(branchId: string, query: ListItemsQuery) {
    const where: Prisma.InventoryItemWhereInput = {
      branchId,
      ...present,
      category: query.category,
      isActive: query.isActive,
      locationId: query.locationId,
      ...(query.lowStock ? { reorderLevel: { gt: 0 }, quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel } } : {}),
      ...(query.search
        ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { code: { contains: query.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryItem.findMany({
        where,
        include: itemRelations,
        orderBy: orderByFor<string, Prisma.InventoryItemOrderByWithRelationInput>(
          query.sort,
          {
            name: (d) => ({ name: d }),
            code: (d) => ({ code: d }),
            category: (d) => ({ category: d }),
            quantityOnHand: (d) => ({ quantityOnHand: d }),
          },
          [{ name: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryItem.count({ where }),
    ]);
    return { rows, total };
  },

  async findItem(branchId: string, id: string, db: Db = prisma) {
    return db.inventoryItem.findFirst({ where: { id, branchId, ...present }, include: itemRelations });
  },

  async findItemsByIds(branchId: string, ids: string[], db: Db = prisma) {
    return db.inventoryItem.findMany({ where: { branchId, id: { in: ids }, ...present } });
  },

  async createItem(data: Prisma.InventoryItemUncheckedCreateInput, db: Db = prisma) {
    return db.inventoryItem.create({ data, include: itemRelations });
  },

  async updateItem(id: string, data: Prisma.InventoryItemUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.inventoryItem.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion }, include: itemRelations });
  },

  // Indent lines still waiting for this item: an item on an open indent cannot be removed.
  async countOpenIndentLines(itemId: string, db: Db = prisma) {
    return db.inventoryIndentLine.count({ where: { itemId, indent: { status: { in: ['REQUESTED', 'PARTLY_ISSUED'] } } } });
  },

  // Batches with stock left, in the order they are issued: earliest expiry first, batches
  // without an expiry last, then oldest received first.
  async batchesInStock(itemId: string, db: Db = prisma) {
    return db.inventoryBatch.findMany({
      where: { itemId, quantity: { gt: 0 } },
      include: { location: { select: { id: true, name: true } } },
      orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
    });
  },

  async findBatch(itemId: string, batchId: string, db: Db = prisma) {
    return db.inventoryBatch.findFirst({ where: { id: batchId, itemId } });
  },

  // Batches past their expiry (before `today`) that still hold stock.
  async expiredBatches(itemId: string, today: Date, db: Db = prisma) {
    return db.inventoryBatch.findMany({ where: { itemId, quantity: { gt: 0 }, expiryDate: { lt: today } }, orderBy: { expiryDate: 'asc' } });
  },

  async recentMovements(itemId: string, take = 30) {
    return prisma.inventoryMovement.findMany({ where: { itemId }, orderBy: { createdAt: 'desc' }, take });
  },

  // ---- Stock (always inside the caller's transaction) ----

  async addStock(itemId: string, quantity: number, db: Db) {
    const item = await db.inventoryItem.update({ where: { id: itemId }, data: { quantityOnHand: { increment: quantity } } });
    return item.quantityOnHand;
  },

  // Takes stock only if enough is left, as one statement: the row lock it takes makes a
  // second issue of the same item wait, then re-check. Returns the balance, or null if short.
  async takeStock(itemId: string, quantity: number, db: Db) {
    const { count } = await db.inventoryItem.updateMany({
      where: { id: itemId, quantityOnHand: { gte: quantity } },
      data: { quantityOnHand: { decrement: quantity } },
    });
    if (count === 0) return null;
    const item = await db.inventoryItem.findUniqueOrThrow({ where: { id: itemId }, select: { quantityOnHand: true } });
    return item.quantityOnHand;
  },

  async createBatch(data: Prisma.InventoryBatchUncheckedCreateInput, db: Db) {
    return db.inventoryBatch.create({ data });
  },

  async takeFromBatch(batchId: string, quantity: number, db: Db) {
    return db.inventoryBatch.update({ where: { id: batchId }, data: { quantity: { decrement: quantity } } });
  },

  // Like takeStock, for one batch: false when the batch holds less than asked.
  async takeFromBatchIfEnough(batchId: string, quantity: number, db: Db) {
    const { count } = await db.inventoryBatch.updateMany({ where: { id: batchId, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
    return count === 1;
  },

  async addToBatch(batchId: string, quantity: number, db: Db) {
    return db.inventoryBatch.update({ where: { id: batchId }, data: { quantity: { increment: quantity } } });
  },

  async createMovement(data: Prisma.InventoryMovementUncheckedCreateInput, db: Db) {
    return db.inventoryMovement.create({ data });
  },

  async createAdjustment(data: Prisma.InventoryAdjustmentUncheckedCreateInput, db: Db) {
    return db.inventoryAdjustment.create({ data });
  },

  async findAdjustments(ids: string[]) {
    return ids.length ? prisma.inventoryAdjustment.findMany({ where: { id: { in: ids } }, select: { id: true, kind: true, reason: true, note: true } }) : [];
  },

  // ---- All batches across the store ----

  async listBatches(branchId: string, query: ListBatchesQuery, today: Date, soon: Date) {
    const expiry: Prisma.InventoryBatchWhereInput =
      query.expiry === 'expired'
        ? { expiryDate: { lt: today } }
        : query.expiry === 'soon'
          ? { expiryDate: { gte: today, lte: soon } }
          : query.expiry === 'ok'
            ? { OR: [{ expiryDate: null }, { expiryDate: { gt: soon } }] }
            : {};
    const where: Prisma.InventoryBatchWhereInput = {
      branchId,
      quantity: { gt: 0 },
      locationId: query.locationId,
      item: { ...present, category: query.category },
      ...expiry,
      ...(query.search
        ? {
            AND: [
              {
                OR: [
                  { batchNumber: { contains: query.search, mode: 'insensitive' } },
                  { item: { name: { contains: query.search, mode: 'insensitive' } } },
                  { item: { code: { contains: query.search, mode: 'insensitive' } } },
                ],
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryBatch.findMany({
        where,
        include: { item: { select: { ...itemSummary, category: true } }, location: { select: { id: true, name: true } } },
        orderBy: orderByFor<string, Prisma.InventoryBatchOrderByWithRelationInput>(
          query.sort,
          {
            expiryDate: (d) => ({ expiryDate: { sort: d, nulls: 'last' } }),
            quantity: (d) => ({ quantity: d }),
            receivedAt: (d) => ({ receivedAt: d }),
            itemName: (d) => ({ item: { name: d } }),
          },
          [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryBatch.count({ where }),
    ]);
    return { rows, total };
  },

  // ---- Overview ----

  // Items, units and value at cost per category, for items still in the store.
  async totalsByCategory(branchId: string) {
    const rows = await prisma.$queryRaw<{ category: string; items: bigint; units: bigint | null; value: bigint | null }[]>`
      SELECT i.category::text AS category,
             COUNT(DISTINCT i.id) AS items,
             SUM(b.quantity) AS units,
             SUM(b.quantity::bigint * b.unit_cost_minor) AS value
      FROM inventory.inventory_item i
      LEFT JOIN inventory.inventory_batch b ON b.item_id = i.id AND b.quantity > 0
      WHERE i.branch_id = ${branchId}::uuid AND i.deleted_at IS NULL AND i.is_active
      GROUP BY i.category`;
    return rows.map((r) => ({ category: r.category, items: Number(r.items), units: Number(r.units ?? 0), valueMinor: Number(r.value ?? 0) }));
  },

  async overviewCounts(branchId: string, today: Date, soon: Date) {
    const inStore = { branchId, ...present, isActive: true };
    const [outOfStock, needToOrder, expired, expiringSoon] = await prisma.$transaction([
      prisma.inventoryItem.count({ where: { ...inStore, quantityOnHand: 0 } }),
      prisma.inventoryItem.count({ where: { ...inStore, reorderLevel: { gt: 0 }, quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel } } }),
      prisma.inventoryBatch.count({ where: { branchId, quantity: { gt: 0 }, expiryDate: { lt: today }, item: present } }),
      prisma.inventoryBatch.count({ where: { branchId, quantity: { gt: 0 }, expiryDate: { gte: today, lte: soon }, item: present } }),
    ]);
    return { outOfStock, needToOrder, expired, expiringSoon };
  },

  // Items at or below their reorder level, emptiest first.
  async reorderCandidates(branchId: string, take = 50) {
    return prisma.inventoryItem.findMany({
      where: { branchId, ...present, isActive: true, reorderLevel: { gt: 0 }, quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel } },
      include: itemRelations,
      orderBy: [{ quantityOnHand: 'asc' }, { name: 'asc' }],
      take,
    });
  },

  // The cost each item was last bought at, for estimating an order.
  async lastUnitCosts(itemIds: string[]) {
    if (itemIds.length === 0) return new Map<string, number>();
    const lines = await prisma.inventoryPurchaseLine.findMany({
      where: { itemId: { in: itemIds } },
      orderBy: { createdAt: 'desc' },
      distinct: ['itemId'],
      select: { itemId: true, unitCostMinor: true },
    });
    return new Map(lines.map((l) => [l.itemId, l.unitCostMinor]));
  },

  // Expired batches and those expiring by `soon`, earliest first.
  async expiringBatches(branchId: string, soon: Date, take = 50) {
    return prisma.inventoryBatch.findMany({
      where: { branchId, quantity: { gt: 0 }, expiryDate: { lte: soon }, item: present },
      include: { item: { select: itemSummary }, location: { select: { id: true, name: true } } },
      orderBy: { expiryDate: 'asc' },
      take,
    });
  },

  // ---- Locations ----

  async listLocations(branchId: string, query: ListLocationsQuery) {
    const where: Prisma.InventoryLocationWhereInput = {
      branchId,
      isActive: query.isActive,
      ...(query.search
        ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { code: { contains: query.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryLocation.findMany({
        where,
        orderBy: orderByFor<string, Prisma.InventoryLocationOrderByWithRelationInput>(
          query.sort,
          { name: (d) => ({ name: d }), code: (d) => ({ code: d }) },
          [{ name: 'asc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryLocation.count({ where }),
    ]);
    return { rows, total };
  },

  // What each location holds now: batches, units and value at cost.
  async stockByLocation(branchId: string, locationIds: string[]) {
    if (locationIds.length === 0) return new Map<string, { batches: number; units: number; valueMinor: number }>();
    const rows = await prisma.$queryRaw<{ location_id: string; batches: bigint; units: bigint; value: bigint }[]>`
      SELECT b.location_id, COUNT(*) AS batches, SUM(b.quantity) AS units, SUM(b.quantity::bigint * b.unit_cost_minor) AS value
      FROM inventory.inventory_batch b
      JOIN inventory.inventory_item i ON i.id = b.item_id AND i.deleted_at IS NULL
      WHERE b.branch_id = ${branchId}::uuid AND b.quantity > 0 AND b.location_id IN (${Prisma.join(locationIds.map((id) => Prisma.sql`${id}::uuid`))})
      GROUP BY b.location_id`;
    return new Map(rows.map((r) => [r.location_id, { batches: Number(r.batches), units: Number(r.units), valueMinor: Number(r.value) }]));
  },

  async findLocation(branchId: string, id: string, db: Db = prisma) {
    return db.inventoryLocation.findFirst({ where: { id, branchId } });
  },

  async createLocation(data: Prisma.InventoryLocationUncheckedCreateInput, db: Db = prisma) {
    return db.inventoryLocation.create({ data });
  },

  async updateLocation(id: string, data: Prisma.InventoryLocationUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.inventoryLocation.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Suppliers ----

  async listSuppliers(hospitalId: string, query: ListSuppliersQuery) {
    const where: Prisma.InventorySupplierWhereInput = {
      hospitalId,
      isActive: query.isActive,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { contactPerson: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { gstin: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventorySupplier.findMany({
        where,
        orderBy: orderByFor<string, Prisma.InventorySupplierOrderByWithRelationInput>(query.sort, { name: (d) => ({ name: d }) }, [{ name: 'asc' }]),
        ...skipTake(query),
      }),
      prisma.inventorySupplier.count({ where }),
    ]);
    return { rows, total };
  },

  async findSupplier(hospitalId: string, id: string, db: Db = prisma) {
    return db.inventorySupplier.findFirst({ where: { id, hospitalId } });
  },

  async createSupplier(data: Prisma.InventorySupplierUncheckedCreateInput, db: Db = prisma) {
    return db.inventorySupplier.create({ data });
  },

  async updateSupplier(id: string, data: Prisma.InventorySupplierUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.inventorySupplier.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // ---- Goods received ----

  async listPurchases(branchId: string, query: ListPurchasesQuery) {
    const where: Prisma.InventoryPurchaseWhereInput = {
      branchId,
      supplierId: query.supplierId,
      ...(query.search
        ? {
            OR: [
              { purchaseNumber: { contains: query.search, mode: 'insensitive' } },
              { supplierInvoiceNumber: { contains: query.search, mode: 'insensitive' } },
              { supplier: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryPurchase.findMany({
        where,
        include: { supplier: { select: { id: true, name: true } }, _count: { select: { lines: true } } },
        orderBy: orderByFor<string, Prisma.InventoryPurchaseOrderByWithRelationInput>(
          query.sort,
          { receivedAt: (d) => ({ receivedAt: d }), purchaseNumber: (d) => ({ purchaseNumber: d }) },
          [{ receivedAt: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryPurchase.count({ where }),
    ]);
    return { rows, total };
  },

  async findPurchase(branchId: string, id: string) {
    return prisma.inventoryPurchase.findFirst({
      where: { id, branchId },
      include: {
        supplier: { select: { id: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        lines: { include: { item: { select: itemSummary } }, orderBy: { createdAt: 'asc' } },
      },
    });
  },

  async createPurchase(data: Prisma.InventoryPurchaseUncheckedCreateInput, db: Db) {
    return db.inventoryPurchase.create({ data });
  },

  // ---- Indents ----

  async listIndents(branchId: string, query: ListIndentsQuery) {
    const where: Prisma.InventoryIndentWhereInput = {
      branchId,
      status: query.status,
      departmentId: query.departmentId,
      ...(query.search ? { indentNumber: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryIndent.findMany({
        where,
        include: { _count: { select: { lines: true } } },
        orderBy: orderByFor<string, Prisma.InventoryIndentOrderByWithRelationInput>(
          query.sort,
          { requestedAt: (d) => ({ requestedAt: d }), indentNumber: (d) => ({ indentNumber: d }) },
          [{ requestedAt: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryIndent.count({ where }),
    ]);
    return { rows, total };
  },

  async findIndent(branchId: string, id: string, db: Db = prisma) {
    return db.inventoryIndent.findFirst({
      where: { id, branchId },
      include: { lines: { include: { item: { select: itemSummary } }, orderBy: { createdAt: 'asc' } } },
    });
  },

  async createIndent(data: Prisma.InventoryIndentUncheckedCreateInput, db: Db) {
    return db.inventoryIndent.create({ data });
  },

  async updateIndent(id: string, data: Prisma.InventoryIndentUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.inventoryIndent.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  async addIssuedToLine(lineId: string, quantity: number, db: Db) {
    return db.inventoryIndentLine.update({ where: { id: lineId }, data: { quantityIssued: { increment: quantity } } });
  },
};
