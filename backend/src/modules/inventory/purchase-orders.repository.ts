import { orderByFor, skipTake } from '../../common/pagination.ts';
import { bumpVersion, versionWhere } from '../../common/optimistic-lock.ts';
import { prisma, type Prisma, type Db } from '../../database/client.ts';
import type { ListPurchaseOrdersQuery, ListVendorReturnsQuery } from './purchase-orders.schemas.ts';

// Purchase orders and vendor returns: inventory's own tables, queried only here.
const itemRef = { id: true, code: true, name: true, unit: true, quantityOnHand: true } as const;
const supplierRef = { select: { id: true, name: true } } as const;

export const purchaseOrdersRepository = {
  // ---- Purchase orders ----

  async listOrders(branchId: string, query: ListPurchaseOrdersQuery) {
    const where: Prisma.InventoryPurchaseOrderWhereInput = {
      branchId,
      status: query.status,
      supplierId: query.supplierId,
      ...(query.search
        ? { OR: [{ poNumber: { contains: query.search, mode: 'insensitive' } }, { supplier: { name: { contains: query.search, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryPurchaseOrder.findMany({
        where,
        include: { supplier: supplierRef, _count: { select: { lines: true } } },
        orderBy: orderByFor<string, Prisma.InventoryPurchaseOrderOrderByWithRelationInput>(
          query.sort,
          { createdAt: (d) => ({ createdAt: d }), poNumber: (d) => ({ poNumber: d }), expectedDate: (d) => ({ expectedDate: { sort: d, nulls: 'last' } }), totalMinor: (d) => ({ totalMinor: d }) },
          [{ createdAt: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryPurchaseOrder.count({ where }),
    ]);
    return { rows, total };
  },

  async findOrder(branchId: string, id: string, db: Db = prisma) {
    return db.inventoryPurchaseOrder.findFirst({
      where: { id, branchId },
      include: {
        supplier: supplierRef,
        lines: { include: { item: { select: itemRef } }, orderBy: { createdAt: 'asc' } },
        purchases: { select: { id: true, purchaseNumber: true, receivedAt: true, totalMinor: true }, orderBy: { receivedAt: 'asc' } },
      },
    });
  },

  async createOrder(data: Prisma.InventoryPurchaseOrderUncheckedCreateInput, db: Db) {
    return db.inventoryPurchaseOrder.create({ data });
  },

  async updateOrder(id: string, data: Prisma.InventoryPurchaseOrderUncheckedUpdateInput, db: Db, expectedVersion?: number) {
    return db.inventoryPurchaseOrder.update({ where: { id, ...versionWhere(expectedVersion) }, data: { ...data, ...bumpVersion } });
  },

  // Replaces every line of a draft (edits send the whole order).
  async replaceOrderLines(orderId: string, lines: Prisma.InventoryPurchaseOrderLineCreateManyInput[], db: Db) {
    await db.inventoryPurchaseOrderLine.deleteMany({ where: { orderId } });
    await db.inventoryPurchaseOrderLine.createMany({ data: lines });
  },

  // Only if the order is still at the version read: two receipts against one order queue up
  // on the row and the second one re-reads. Returns false when someone got there first.
  async lockOrder(id: string, expectedVersion: number, data: Prisma.InventoryPurchaseOrderUncheckedUpdateManyInput, db: Db) {
    const { count } = await db.inventoryPurchaseOrder.updateMany({ where: { id, version: expectedVersion }, data: { ...data, ...bumpVersion } });
    return count === 1;
  },

  async addReceivedToOrderLine(lineId: string, quantity: number, db: Db) {
    return db.inventoryPurchaseOrderLine.update({ where: { id: lineId }, data: { quantityReceived: { increment: quantity } } });
  },

  // ---- Vendor returns ----

  async listReturns(branchId: string, query: ListVendorReturnsQuery) {
    const where: Prisma.InventoryVendorReturnWhereInput = {
      branchId,
      supplierId: query.supplierId,
      ...(query.search
        ? { OR: [{ returnNumber: { contains: query.search, mode: 'insensitive' } }, { supplier: { name: { contains: query.search, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.inventoryVendorReturn.findMany({
        where,
        include: { supplier: supplierRef, _count: { select: { lines: true } } },
        orderBy: orderByFor<string, Prisma.InventoryVendorReturnOrderByWithRelationInput>(
          query.sort,
          { returnedAt: (d) => ({ returnedAt: d }), returnNumber: (d) => ({ returnNumber: d }) },
          [{ returnedAt: 'desc' }],
        ),
        ...skipTake(query),
      }),
      prisma.inventoryVendorReturn.count({ where }),
    ]);
    return { rows, total };
  },

  async findReturn(branchId: string, id: string) {
    return prisma.inventoryVendorReturn.findFirst({
      where: { id, branchId },
      include: {
        supplier: supplierRef,
        lines: { include: { item: { select: itemRef }, batch: { select: { batchNumber: true, expiryDate: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
  },

  async createReturn(data: Prisma.InventoryVendorReturnUncheckedCreateInput, db: Db) {
    return db.inventoryVendorReturn.create({ data });
  },

  // Batches of this branch with their item, for checking a return.
  async findBatches(branchId: string, ids: string[], db: Db = prisma) {
    return db.inventoryBatch.findMany({ where: { branchId, id: { in: ids }, item: { deletedAt: null } }, include: { item: true } });
  },
};
