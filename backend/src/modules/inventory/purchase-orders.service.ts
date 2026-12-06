import { auditService } from '../../audit/index.ts';
import { badRequest, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { assertVersion, staleRecord } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InventoryPoStatus } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as stock } from './inventory.repository.ts';
import { purchaseOrdersRepository as repo } from './purchase-orders.repository.ts';
import type {
  CreatePurchaseOrderInput,
  CreateVendorReturnInput,
  ListPurchaseOrdersQuery,
  ListVendorReturnsQuery,
  UpdatePurchaseOrderInput,
} from './purchase-orders.schemas.ts';

const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

// Tax on a line, rounded to the paisa: 1800 basis points is 18%.
export function priceLine(quantity: number, unitRateMinor: number, taxRateBasisPoints: number) {
  const lineSubtotalMinor = quantity * unitRateMinor;
  const lineTaxMinor = Math.round((lineSubtotalMinor * taxRateBasisPoints) / 10_000);
  return { lineSubtotalMinor, lineTaxMinor, lineTotalMinor: lineSubtotalMinor + lineTaxMinor };
}

// Every item must be in this store and in use; the supplier must be active.
async function checkOrder(ctx: AuthedContext, input: CreatePurchaseOrderInput, db: Db = prisma) {
  const supplier = await stock.findSupplier(ctx.user.hospitalId, input.supplierId, db);
  if (!supplier || !supplier.isActive) throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier.');
  const ids = input.lines.map((l) => l.itemId);
  const items = new Map((await stock.findItemsByIds(ctx.user.branchId, ids, db)).map((i) => [i.id, i]));
  for (const itemId of ids) {
    const item = items.get(itemId);
    if (!item) throw businessRule('INVALID_ITEM', 'One of the items is not in this store. Choose items from the list.');
    if (!item.isActive) throw businessRule('INACTIVE_ITEM', `${item.name} is no longer in use. Reactivate it first, or choose another item.`);
  }
  return supplier;
}

function pricedLines(ctx: AuthedContext, input: CreatePurchaseOrderInput) {
  const lines = input.lines.map((l) => ({
    ...scope(ctx),
    itemId: l.itemId,
    quantityOrdered: l.quantity,
    unitRateMinor: l.unitRateMinor,
    taxRateBasisPoints: l.taxRateBasisPoints,
    ...priceLine(l.quantity, l.unitRateMinor, l.taxRateBasisPoints),
  }));
  const totals = lines.reduce(
    (t, l) => ({ subtotalMinor: t.subtotalMinor + l.lineSubtotalMinor, taxMinor: t.taxMinor + l.lineTaxMinor, totalMinor: t.totalMinor + l.lineTotalMinor }),
    { subtotalMinor: 0, taxMinor: 0, totalMinor: 0 },
  );
  return { lines, totals };
}

type OrderRow = NonNullable<Awaited<ReturnType<typeof repo.findOrder>>>;

async function loadOrder(ctx: AuthedContext, id: string, db: Db = prisma) {
  const order = await repo.findOrder(ctx.user.branchId, id, db);
  if (!order) throw notFound('Purchase order');
  return order;
}

function assertStatus(order: OrderRow, allowed: InventoryPoStatus[], action: string) {
  if (!allowed.includes(order.status)) {
    throw businessRule('PO_WRONG_STATUS', `Purchase order ${order.poNumber} is ${order.status.toLowerCase().replace('_', ' ')}; it cannot be ${action} now.`);
  }
}

export const purchaseOrdersService = {
  async listOrders(ctx: AuthedContext, query: ListPurchaseOrdersQuery) {
    const { rows, total } = await repo.listOrders(ctx.user.branchId, query);
    const names = await usersService.names(ctx, rows.map((r) => r.createdBy));
    return toPage(
      rows.map(({ _count, expectedDate, ...o }) => ({
        id: o.id,
        poNumber: o.poNumber,
        supplier: o.supplier,
        status: o.status,
        expectedDate: isoDate(expectedDate),
        subtotalMinor: o.subtotalMinor,
        taxMinor: o.taxMinor,
        totalMinor: o.totalMinor,
        lineCount: _count.lines,
        createdBy: o.createdBy ? { id: o.createdBy, name: names.get(o.createdBy) ?? null } : null,
        createdAt: o.createdAt,
        version: o.version,
      })),
      total,
      query,
    );
  },

  async getOrder(ctx: AuthedContext, id: string) {
    const o = await loadOrder(ctx, id);
    const people = [o.createdBy, o.submittedBy, o.approvedBy, o.rejectedBy, o.cancelledBy];
    const names = await usersService.names(ctx, people);
    const who = (userId: string | null) => (userId ? { id: userId, name: names.get(userId) ?? null } : null);
    return {
      id: o.id,
      poNumber: o.poNumber,
      supplier: o.supplier,
      status: o.status,
      expectedDate: isoDate(o.expectedDate),
      notes: o.notes,
      subtotalMinor: o.subtotalMinor,
      taxMinor: o.taxMinor,
      totalMinor: o.totalMinor,
      createdBy: who(o.createdBy),
      createdAt: o.createdAt,
      submittedBy: who(o.submittedBy),
      submittedAt: o.submittedAt,
      approvedBy: who(o.approvedBy),
      approvedAt: o.approvedAt,
      rejectedBy: who(o.rejectedBy),
      rejectedAt: o.rejectedAt,
      rejectionReason: o.rejectionReason,
      cancelledBy: who(o.cancelledBy),
      cancelledAt: o.cancelledAt,
      cancelReason: o.cancelReason,
      version: o.version,
      lines: o.lines.map((l) => ({
        id: l.id,
        item: l.item,
        quantityOrdered: l.quantityOrdered,
        quantityReceived: l.quantityReceived,
        quantityOpen: l.quantityOrdered - l.quantityReceived,
        unitRateMinor: l.unitRateMinor,
        taxRateBasisPoints: l.taxRateBasisPoints,
        lineSubtotalMinor: l.lineSubtotalMinor,
        lineTaxMinor: l.lineTaxMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
      receipts: o.purchases,
    };
  },

  async createOrder(ctx: AuthedContext, input: CreatePurchaseOrderInput) {
    const supplier = await checkOrder(ctx, input);
    const { lines, totals } = pricedLines(ctx, input);
    const id = await prisma.$transaction(async (tx) => {
      const poNumber = await settingsService.nextId(ctx, 'inventory_po', tx);
      const order = await repo.createOrder(
        {
          ...scope(ctx),
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          poNumber,
          supplierId: supplier.id,
          expectedDate: input.expectedDate ? toDate(input.expectedDate) : null,
          notes: input.notes,
          ...totals,
          lines: { create: lines.map(({ hospitalId, branchId, ...l }) => ({ hospitalId, branchId, ...l })) },
        },
        tx,
      );
      await auditService.record(ctx, { action: 'create', entity: 'inventory_purchase_order', entityId: order.id, summary: `Drafted purchase order ${poNumber} to ${supplier.name}` }, tx);
      return order.id;
    });
    return this.getOrder(ctx, id);
  },

  // Only a draft can change; the whole order is sent again.
  async updateOrder(ctx: AuthedContext, id: string, input: UpdatePurchaseOrderInput) {
    const supplier = await checkOrder(ctx, input);
    const { lines, totals } = pricedLines(ctx, input);
    await prisma.$transaction(async (tx) => {
      const order = await loadOrder(ctx, id, tx);
      assertStatus(order, ['DRAFT'], 'edited');
      assertVersion('purchase order', order, input.version);
      await repo.updateOrder(
        id,
        { supplierId: supplier.id, expectedDate: input.expectedDate ? toDate(input.expectedDate) : null, notes: input.notes, ...totals, updatedBy: ctx.user.id },
        tx,
        input.version,
      );
      await repo.replaceOrderLines(id, lines.map((l) => ({ ...l, orderId: id })), tx);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'inventory_purchase_order',
          entityId: id,
          summary: `Edited purchase order ${order.poNumber}`,
          changes: { totalMinor: { from: order.totalMinor, to: totals.totalMinor }, lines: { from: order.lines.length, to: lines.length } },
        },
        tx,
      );
    });
    return this.getOrder(ctx, id);
  },

  async submitOrder(ctx: AuthedContext, id: string, input: { version: number }) {
    await prisma.$transaction(async (tx) => {
      const order = await loadOrder(ctx, id, tx);
      assertStatus(order, ['DRAFT'], 'submitted');
      assertVersion('purchase order', order, input.version);
      await repo.updateOrder(id, { status: 'SUBMITTED', submittedAt: new Date(), submittedBy: ctx.user.id, updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'inventory_purchase_order', entityId: id, summary: `Submitted purchase order ${order.poNumber} for approval` }, tx);
    });
    return this.getOrder(ctx, id);
  },

  // Four eyes: whoever drafted the order cannot approve or reject it.
  async decideOrder(ctx: AuthedContext, id: string, input: { version: number; approve: boolean; reason?: string }) {
    await prisma.$transaction(async (tx) => {
      const order = await loadOrder(ctx, id, tx);
      assertStatus(order, ['SUBMITTED'], input.approve ? 'approved' : 'rejected');
      if (order.createdBy === ctx.user.id) throw forbidden('You drafted this purchase order. Someone else must approve or reject it.');
      assertVersion('purchase order', order, input.version);
      const now = new Date();
      const data = input.approve
        ? { status: 'APPROVED' as const, approvedAt: now, approvedBy: ctx.user.id }
        : { status: 'REJECTED' as const, rejectedAt: now, rejectedBy: ctx.user.id, rejectionReason: input.reason ?? null };
      await repo.updateOrder(id, { ...data, updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(
        ctx,
        {
          action: 'update',
          entity: 'inventory_purchase_order',
          entityId: id,
          summary: input.approve ? `Approved purchase order ${order.poNumber}` : `Rejected purchase order ${order.poNumber}: ${input.reason}`,
        },
        tx,
      );
    });
    return this.getOrder(ctx, id);
  },

  // Nothing received yet: a draft, submitted or approved order can be stopped.
  async cancelOrder(ctx: AuthedContext, id: string, input: { version: number; reason: string | null }) {
    await prisma.$transaction(async (tx) => {
      const order = await loadOrder(ctx, id, tx);
      assertStatus(order, ['DRAFT', 'SUBMITTED', 'APPROVED'], 'cancelled');
      assertVersion('purchase order', order, input.version);
      await repo.updateOrder(id, { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: ctx.user.id, cancelReason: input.reason, updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'inventory_purchase_order', entityId: id, summary: `Cancelled purchase order ${order.poNumber}${input.reason ? `: ${input.reason}` : ''}` }, tx);
    });
    return this.getOrder(ctx, id);
  },

  // Called by createPurchase inside its transaction, before stock moves: checks the delivery
  // against what is still open on the order, records it on the order lines and moves the order
  // to PARTIALLY_RECEIVED or RECEIVED. The order row is locked by version, so two deliveries
  // against one order cannot both take the same open quantity.
  async receiveAgainstOrder(
    ctx: AuthedContext,
    tx: Db,
    orderId: string,
    supplierId: string,
    lines: { itemId: string; quantity: number; purchaseOrderLineId: string | null }[],
  ) {
    const order = await loadOrder(ctx, orderId, tx);
    assertStatus(order, ['APPROVED', 'PARTIALLY_RECEIVED'], 'received against');
    if (order.supplierId !== supplierId) throw businessRule('PO_SUPPLIER_MISMATCH', `Purchase order ${order.poNumber} is to ${order.supplier.name}. Receive it from that supplier.`);
    const byId = new Map(order.lines.map((l) => [l.id, l]));
    const receiving = new Map<string, number>();
    for (const line of lines) {
      if (!line.purchaseOrderLineId) throw badRequest(`Every line must point at a line of purchase order ${order.poNumber}.`);
      const orderLine = byId.get(line.purchaseOrderLineId);
      if (!orderLine) throw badRequest(`One of the lines is not on purchase order ${order.poNumber}. Reload and try again.`);
      if (orderLine.itemId !== line.itemId) throw badRequest(`A line does not match the item ordered on ${order.poNumber}. Reload and try again.`);
      receiving.set(orderLine.id, (receiving.get(orderLine.id) ?? 0) + line.quantity);
    }
    for (const [lineId, quantity] of receiving) {
      const orderLine = byId.get(lineId)!;
      const open = orderLine.quantityOrdered - orderLine.quantityReceived;
      if (quantity > open) {
        throw businessRule('MORE_THAN_ORDERED', `Only ${open} ${orderLine.item.unit} of ${orderLine.item.name} are still open on ${order.poNumber}.`);
      }
    }
    const complete = order.lines.every((l) => l.quantityReceived + (receiving.get(l.id) ?? 0) >= l.quantityOrdered);
    if (!(await repo.lockOrder(order.id, order.version, { status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED', updatedBy: ctx.user.id }, tx))) {
      throw staleRecord('purchase order');
    }
    for (const [lineId, quantity] of receiving) await repo.addReceivedToOrderLine(lineId, quantity, tx);
    await auditService.record(
      ctx,
      { action: 'update', entity: 'inventory_purchase_order', entityId: order.id, summary: `Goods received against ${order.poNumber}${complete ? ' (complete)' : ''}` },
      tx,
    );
    return order;
  },

  // ---- Vendor returns ----

  async listReturns(ctx: AuthedContext, query: ListVendorReturnsQuery) {
    const { rows, total } = await repo.listReturns(ctx.user.branchId, query);
    return toPage(
      rows.map(({ _count, ...r }) => ({
        id: r.id,
        returnNumber: r.returnNumber,
        supplier: r.supplier,
        reason: r.reason,
        note: r.note,
        totalMinor: r.totalMinor,
        returnedAt: r.returnedAt,
        lineCount: _count.lines,
      })),
      total,
      query,
    );
  },

  async getReturn(ctx: AuthedContext, id: string) {
    const r = await repo.findReturn(ctx.user.branchId, id);
    if (!r) throw notFound('Vendor return');
    const names = await usersService.names(ctx, [r.createdBy]);
    return {
      id: r.id,
      returnNumber: r.returnNumber,
      supplier: r.supplier,
      reason: r.reason,
      note: r.note,
      totalMinor: r.totalMinor,
      returnedAt: r.returnedAt,
      returnedBy: r.createdBy ? { id: r.createdBy, name: names.get(r.createdBy) ?? null } : null,
      lines: r.lines.map((l) => ({
        id: l.id,
        item: l.item,
        batchId: l.batchId,
        batchNumber: l.batch.batchNumber,
        expiryDate: isoDate(l.batch.expiryDate),
        quantity: l.quantity,
        unitCostMinor: l.unitCostMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
    };
  },

  // Stock leaves the store back to the supplier: from the named batches, at their cost.
  async createReturn(ctx: AuthedContext, input: CreateVendorReturnInput) {
    const supplier = await stock.findSupplier(ctx.user.hospitalId, input.supplierId);
    if (!supplier) throw businessRule('INVALID_SUPPLIER', 'Choose a supplier.');
    const id = await prisma.$transaction(async (tx) => {
      const batches = new Map((await repo.findBatches(ctx.user.branchId, input.lines.map((l) => l.batchId), tx)).map((b) => [b.id, b]));
      for (const line of input.lines) {
        if (!batches.has(line.batchId)) throw businessRule('INVALID_BATCH', 'One of the batches is not in this store. Reload and choose again.');
      }
      const returnNumber = await settingsService.nextId(ctx, 'inventory_return', tx);
      const lines = input.lines.map((l) => {
        const batch = batches.get(l.batchId)!;
        return { ...scope(ctx), itemId: batch.itemId, batchId: batch.id, quantity: l.quantity, unitCostMinor: batch.unitCostMinor, lineTotalMinor: l.quantity * batch.unitCostMinor };
      });
      const created = await repo.createReturn(
        {
          ...scope(ctx),
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          returnNumber,
          supplierId: supplier.id,
          reason: input.reason,
          note: input.note,
          totalMinor: lines.reduce((sum, l) => sum + l.lineTotalMinor, 0),
          lines: { create: lines },
        },
        tx,
      );
      // Items in a fixed order so two stock changes on the same items cannot deadlock.
      for (const line of [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId))) {
        const item = batches.get(line.batchId)!.item;
        const balance = await stock.takeStock(item.id, line.quantity, tx);
        if (balance === null || !(await stock.takeFromBatchIfEnough(line.batchId, line.quantity, tx))) {
          const batch = batches.get(line.batchId)!;
          throw businessRule('INSUFFICIENT_STOCK', `Batch ${batch.batchNumber ?? 'without a number'} of ${item.name} holds only ${batch.quantity} ${item.unit}.`);
        }
        await stock.createMovement(
          { ...scope(ctx), itemId: item.id, batchId: line.batchId, type: 'RETURN', quantity: -line.quantity, balanceAfter: balance, referenceId: created.id, referenceNumber: returnNumber, createdBy: ctx.user.id },
          tx,
        );
        if (item.reorderLevel > 0 && balance <= item.reorderLevel) {
          await publish(ctx, { name: 'InventoryStockLow', itemId: item.id, itemName: item.name, currentStock: balance, reorderLevel: item.reorderLevel, branchId: ctx.user.branchId, hospitalId: ctx.user.hospitalId }, tx);
        }
      }
      await auditService.record(
        ctx,
        { action: 'create', entity: 'inventory_vendor_return', entityId: created.id, summary: `Returned ${lines.length} batch lines to ${supplier.name}, ${returnNumber}` },
        tx,
      );
      return created.id;
    });
    return this.getReturn(ctx, id);
  },
};
