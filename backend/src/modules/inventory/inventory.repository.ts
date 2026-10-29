import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListIndentsQuery, ListItemsQuery, ListPurchasesQuery, ListSuppliersQuery } from './inventory.schemas.ts';

const itemSummary = { id: true, code: true, name: true, unit: true, quantityOnHand: true } as const;

export const inventoryRepository = {
  // ---- Items ----

  async listItems(branchId: string, query: ListItemsQuery) {
    const where: Prisma.InventoryItemWhereInput = {
      branchId,
      category: query.category,
      isActive: query.isActive,
      ...(query.lowStock ? { reorderLevel: { gt: 0 }, quantityOnHand: { lte: prisma.inventoryItem.fields.reorderLevel } } : {}),
      ...(query.search
        ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { code: { contains: query.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryItem.findMany({
        where,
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
    return db.inventoryItem.findFirst({ where: { id, branchId } });
  },

  async findItemsByIds(branchId: string, ids: string[], db: Db = prisma) {
    return db.inventoryItem.findMany({ where: { branchId, id: { in: ids } } });
  },

  async createItem(data: Prisma.InventoryItemUncheckedCreateInput, db: Db = prisma) {
    return db.inventoryItem.create({ data });
  },

  async updateItem(id: string, data: Prisma.InventoryItemUncheckedUpdateInput, db: Db = prisma, expectedVersion?: number) {
    return db.inventoryItem.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Batches with stock left, in the order they are issued: earliest expiry first, batches
  // without an expiry last, then oldest received first.
  async batchesInStock(itemId: string, db: Db = prisma) {
    return db.inventoryBatch.findMany({
      where: { itemId, quantity: { gt: 0 } },
      orderBy: [{ expiryDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
    });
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

  async createMovement(data: Prisma.InventoryMovementUncheckedCreateInput, db: Db) {
    return db.inventoryMovement.create({ data });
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
