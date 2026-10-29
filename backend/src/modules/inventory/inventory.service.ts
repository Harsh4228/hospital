import { auditService, diffChanges } from '../../audit/index.ts';
import { badRequest, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { prisma } from '../../database/client.ts';
import type { InventoryBatch, InventoryItem, InventoryMovement, InventorySupplier } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';
import type {
  CreateIndentInput,
  CreateItemInput,
  CreatePurchaseInput,
  CreateSupplierInput,
  IssueIndentInput,
  ListIndentsQuery,
  ListItemsQuery,
  ListPurchasesQuery,
  ListSuppliersQuery,
  UpdateItemInput,
  UpdateSupplierInput,
} from './inventory.schemas.ts';

const ITEM_FIELDS = ['code', 'name', 'category', 'unit', 'reorderLevel', 'isActive'] as const;
const SUPPLIER_FIELDS = ['name', 'contactPerson', 'phone', 'email', 'gstin', 'address', 'isActive'] as const;

const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);

// Today's date where the hospital is, as YYYY-MM-DD.
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

// Low stock: at or below the reorder level, when the item has one.
const isLowStock = (item: Pick<InventoryItem, 'reorderLevel' | 'quantityOnHand'>) => item.reorderLevel > 0 && item.quantityOnHand <= item.reorderLevel;

function toItem(item: InventoryItem) {
  return { ...item, lowStock: isLowStock(item) };
}

// Which batches an issue takes from: earliest expiry first (the order batchesInStock returns),
// as much as each has, until the quantity is met. Null if the batches cannot cover it.
export function allocateFirstExpiry(batches: Pick<InventoryBatch, 'id' | 'quantity'>[], quantity: number) {
  const takes: { batchId: string; quantity: number }[] = [];
  let left = quantity;
  for (const batch of batches) {
    if (left === 0) break;
    const take = Math.min(batch.quantity, left);
    if (take > 0) {
      takes.push({ batchId: batch.id, quantity: take });
      left -= take;
    }
  }
  return left === 0 ? takes : null;
}

// Every item on a purchase or indent must exist in this branch and still be in use.
async function activeItems(ctx: AuthedContext, ids: string[], db: Parameters<typeof repo.findItemsByIds>[2] = prisma) {
  const items = await repo.findItemsByIds(ctx.user.branchId, [...new Set(ids)], db);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) throw businessRule('INVALID_ITEM', 'One of the items is not in this store. Choose items from the list.');
    if (!item.isActive) throw businessRule('INACTIVE_ITEM', `${item.name} is no longer in use. Reactivate it first, or choose another item.`);
  }
  return byId;
}

export const inventoryService = {
  // ---- Items ----

  async listItems(ctx: AuthedContext, query: ListItemsQuery) {
    const { rows, total } = await repo.listItems(ctx.user.branchId, query);
    return toPage(rows.map(toItem), total, query);
  },

  async getItem(ctx: AuthedContext, id: string) {
    const item = await repo.findItem(ctx.user.branchId, id);
    if (!item) throw notFound('Item');
    const [batches, movements] = await Promise.all([repo.batchesInStock(id), repo.recentMovements(id)]);
    const [names, departments] = await Promise.all([
      usersService.names(ctx, movements.map((m) => m.createdBy)),
      settingsService.departmentNames(ctx, movements.flatMap((m) => (m.departmentId ? [m.departmentId] : []))),
    ]);
    return {
      ...toItem(item),
      batches: batches.map((b) => ({ id: b.id, batchNumber: b.batchNumber, expiryDate: isoDate(b.expiryDate), quantity: b.quantity, receivedAt: b.receivedAt })),
      movements: movements.map((m: InventoryMovement) => ({
        id: m.id,
        type: m.type,
        quantity: m.quantity,
        balanceAfter: m.balanceAfter,
        referenceId: m.referenceId,
        referenceNumber: m.referenceNumber,
        department: m.departmentId ? { id: m.departmentId, name: departments.get(m.departmentId) ?? null } : null,
        by: m.createdBy ? { id: m.createdBy, name: names.get(m.createdBy) ?? null } : null,
        at: m.createdAt,
      })),
    };
  },

  async createItem(ctx: AuthedContext, input: CreateItemInput) {
    const item = await prisma.$transaction(async (tx) => {
      const created = await repo.createItem({ ...input, ...scope(ctx), ...stamp(ctx) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'inventory_item', entityId: created.id, summary: `Added store item ${created.name}` }, tx);
      return created;
    });
    return toItem(item);
  },

  async updateItem(ctx: AuthedContext, id: string, input: UpdateItemInput) {
    const item = await prisma.$transaction(async (tx) => {
      const before = await repo.findItem(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Item');
      assertVersion('item', before, input.version);
      const { version, ...rest } = input;
      const after = await repo.updateItem(id, { ...rest, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, ITEM_FIELDS);
      if (changes) {
        const action = before.isActive === after.isActive ? 'update' : after.isActive ? 'reactivate' : 'deactivate';
        await auditService.record(ctx, { action, entity: 'inventory_item', entityId: id, summary: `Updated store item ${after.name}`, changes }, tx);
      }
      return after;
    });
    return toItem(item);
  },

  // ---- Suppliers ----

  async listSuppliers(ctx: AuthedContext, query: ListSuppliersQuery) {
    const { rows, total } = await repo.listSuppliers(ctx.user.hospitalId, query);
    return toPage(rows, total, query);
  },

  async createSupplier(ctx: AuthedContext, input: CreateSupplierInput) {
    return prisma.$transaction(async (tx) => {
      const supplier = await repo.createSupplier({ ...input, ...scope(ctx), ...stamp(ctx) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'supplier', entityId: supplier.id, summary: `Added supplier ${supplier.name}` }, tx);
      return supplier;
    });
  },

  async updateSupplier(ctx: AuthedContext, id: string, input: UpdateSupplierInput) {
    return prisma.$transaction(async (tx) => {
      const before = await repo.findSupplier(ctx.user.hospitalId, id, tx);
      if (!before) throw notFound('Supplier');
      assertVersion('supplier', before, input.version);
      const { version, ...rest } = input;
      const after: InventorySupplier = await repo.updateSupplier(id, { ...rest, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, SUPPLIER_FIELDS);
      if (changes) {
        const action = before.isActive === after.isActive ? 'update' : after.isActive ? 'reactivate' : 'deactivate';
        await auditService.record(ctx, { action, entity: 'supplier', entityId: id, summary: `Updated supplier ${after.name}`, changes }, tx);
      }
      return after;
    });
  },

  // ---- Goods received ----

  async listPurchases(ctx: AuthedContext, query: ListPurchasesQuery) {
    const { rows, total } = await repo.listPurchases(ctx.user.branchId, query);
    return toPage(
      rows.map(({ _count, invoiceDate, ...p }) => ({ ...p, invoiceDate: isoDate(invoiceDate), lineCount: _count.lines })),
      total,
      query,
    );
  },

  async getPurchase(ctx: AuthedContext, id: string) {
    const purchase = await repo.findPurchase(ctx.user.branchId, id);
    if (!purchase) throw notFound('Goods received note');
    const names = await usersService.names(ctx, [purchase.createdBy]);
    return {
      ...purchase,
      invoiceDate: isoDate(purchase.invoiceDate),
      receivedBy: purchase.createdBy ? { id: purchase.createdBy, name: names.get(purchase.createdBy) ?? null } : null,
      lines: purchase.lines.map((l) => ({ ...l, expiryDate: isoDate(l.expiryDate) })),
    };
  },

  // Stock arrives: one batch per line, the item's stock goes up, and the ledger records it.
  async createPurchase(ctx: AuthedContext, input: CreatePurchaseInput) {
    const supplier = await repo.findSupplier(ctx.user.hospitalId, input.supplierId);
    if (!supplier || !supplier.isActive) throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier.');
    const items = await activeItems(ctx, input.lines.map((l) => l.itemId));
    const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
    const today = todayIn(timezone);
    for (const line of input.lines) {
      if (line.expiryDate && line.expiryDate < today) {
        throw businessRule('EXPIRED_BATCH', `${items.get(line.itemId)!.name}${line.batchNumber ? ` batch ${line.batchNumber}` : ''} expired on ${line.expiryDate}. Do not take it into stock.`);
      }
    }

    const id = await prisma.$transaction(async (tx) => {
      const purchaseNumber = await settingsService.nextId(ctx, 'inventory_purchase', tx);
      const lines = input.lines.map((l) => ({ ...l, lineTotalMinor: l.quantity * l.unitCostMinor }));
      const purchase = await repo.createPurchase(
        {
          ...scope(ctx),
          ...stamp(ctx),
          purchaseNumber,
          supplierId: supplier.id,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          invoiceDate: input.invoiceDate ? toDate(input.invoiceDate) : null,
          note: input.note,
          totalMinor: lines.reduce((sum, l) => sum + l.lineTotalMinor, 0),
          lines: {
            create: lines.map((l) => ({
              itemId: l.itemId,
              batchNumber: l.batchNumber,
              expiryDate: l.expiryDate ? toDate(l.expiryDate) : null,
              quantity: l.quantity,
              unitCostMinor: l.unitCostMinor,
              lineTotalMinor: l.lineTotalMinor,
            })),
          },
        },
        tx,
      );
      for (const line of lines) {
        const batch = await repo.createBatch(
          {
            ...scope(ctx),
            ...stamp(ctx),
            itemId: line.itemId,
            batchNumber: line.batchNumber,
            expiryDate: line.expiryDate ? toDate(line.expiryDate) : null,
            quantity: line.quantity,
            purchaseId: purchase.id,
          },
          tx,
        );
        const balance = await repo.addStock(line.itemId, line.quantity, tx);
        await repo.createMovement(
          {
            ...scope(ctx),
            itemId: line.itemId,
            batchId: batch.id,
            type: 'RECEIPT',
            quantity: line.quantity,
            balanceAfter: balance,
            referenceId: purchase.id,
            referenceNumber: purchaseNumber,
            createdBy: ctx.user.id,
          },
          tx,
        );
      }
      await auditService.record(
        ctx,
        { action: 'create', entity: 'inventory_purchase', entityId: purchase.id, summary: `Received ${purchaseNumber} from ${supplier.name} (${lines.length} item lines)` },
        tx,
      );
      return purchase.id;
    });
    return this.getPurchase(ctx, id);
  },

  // ---- Indents ----

  async listIndents(ctx: AuthedContext, query: ListIndentsQuery) {
    const { rows, total } = await repo.listIndents(ctx.user.branchId, query);
    const [departments, names] = await Promise.all([
      settingsService.departmentNames(ctx, rows.map((r) => r.departmentId)),
      usersService.names(ctx, rows.map((r) => r.requestedBy)),
    ]);
    return toPage(
      rows.map(({ _count, ...i }) => ({
        ...i,
        department: { id: i.departmentId, name: departments.get(i.departmentId) ?? null },
        requestedByName: names.get(i.requestedBy) ?? null,
        lineCount: _count.lines,
      })),
      total,
      query,
    );
  },

  async getIndent(ctx: AuthedContext, id: string) {
    const indent = await repo.findIndent(ctx.user.branchId, id);
    if (!indent) throw notFound('Indent');
    const [departments, names] = await Promise.all([
      settingsService.departmentNames(ctx, [indent.departmentId]),
      usersService.names(ctx, [indent.requestedBy]),
    ]);
    return {
      ...indent,
      department: { id: indent.departmentId, name: departments.get(indent.departmentId) ?? null },
      requestedByName: names.get(indent.requestedBy) ?? null,
      lines: indent.lines.map((l) => ({ ...l, quantityRemaining: l.quantityRequested - l.quantityIssued })),
    };
  },

  async createIndent(ctx: AuthedContext, input: CreateIndentInput) {
    const department = await settingsService.getDepartment(ctx, input.departmentId);
    if (!department || !department.isActive) throw businessRule('INVALID_DEPARTMENT', 'Choose an active department from this branch.');
    await activeItems(ctx, input.lines.map((l) => l.itemId));

    const id = await prisma.$transaction(async (tx) => {
      const indentNumber = await settingsService.nextId(ctx, 'inventory_indent', tx);
      const indent = await repo.createIndent(
        {
          ...scope(ctx),
          ...stamp(ctx),
          indentNumber,
          departmentId: department.id,
          note: input.note,
          requestedBy: ctx.user.id,
          lines: { create: input.lines.map((l) => ({ itemId: l.itemId, quantityRequested: l.quantity })) },
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'inventory_indent', entityId: indent.id, summary: `Raised indent ${indentNumber} for ${department.name}` },
        tx,
      );
      return indent.id;
    });
    return this.getIndent(ctx, id);
  },

  // The store hands over stock: never more than was asked for or than is on the shelf, taken
  // from the batches that expire first. Partial issues are fine; the rest can follow later.
  async issueIndent(ctx: AuthedContext, id: string, input: IssueIndentInput) {
    await prisma.$transaction(async (tx) => {
      const indent = await repo.findIndent(ctx.user.branchId, id, tx);
      if (!indent) throw notFound('Indent');
      if (indent.status !== 'REQUESTED' && indent.status !== 'PARTLY_ISSUED') {
        throw businessRule('INDENT_CLOSED', `Indent ${indent.indentNumber} is ${indent.status === 'ISSUED' ? 'already fully issued' : 'cancelled'}.`);
      }
      assertVersion('indent', indent, input.version);

      const lines = new Map(indent.lines.map((l) => [l.id, l]));
      const issued = new Map<string, number>();
      for (const { lineId, quantity } of input.lines) {
        const line = lines.get(lineId);
        if (!line) throw badRequest('One of the lines is not on this indent. Reload and try again.');
        const remaining = line.quantityRequested - line.quantityIssued;
        if (quantity > remaining) {
          throw businessRule('MORE_THAN_REQUESTED', `Only ${remaining} ${line.item.unit} of ${line.item.name} are still to issue on this indent.`);
        }
        if (quantity > 0) issued.set(lineId, quantity);
      }

      // Items in a fixed order, so two issues touching the same items lock them in the same
      // order and cannot deadlock.
      const toIssue = [...issued.entries()].sort(([a], [b]) => lines.get(a)!.itemId.localeCompare(lines.get(b)!.itemId));
      for (const [lineId, quantity] of toIssue) {
        const line = lines.get(lineId)!;
        const balance = await repo.takeStock(line.itemId, quantity, tx);
        if (balance === null) {
          const item = await repo.findItem(ctx.user.branchId, line.itemId, tx);
          throw businessRule(
            'INSUFFICIENT_STOCK',
            `Only ${item?.quantityOnHand ?? 0} ${line.item.unit} of ${line.item.name} in stock. Issue that many now and the rest after the next delivery.`,
          );
        }
        const takes = allocateFirstExpiry(await repo.batchesInStock(line.itemId, tx), quantity);
        if (!takes) throw businessRule('STOCK_MISMATCH', `The batches of ${line.item.name} do not add up to its stock. Ask IT to check the store records.`);
        let running = balance + quantity;
        for (const take of takes) {
          await repo.takeFromBatch(take.batchId, take.quantity, tx);
          running -= take.quantity;
          await repo.createMovement(
            {
              ...scope(ctx),
              itemId: line.itemId,
              batchId: take.batchId,
              type: 'ISSUE',
              quantity: -take.quantity,
              balanceAfter: running,
              referenceId: indent.id,
              referenceNumber: indent.indentNumber,
              departmentId: indent.departmentId,
              createdBy: ctx.user.id,
            },
            tx,
          );
        }
        await repo.addIssuedToLine(lineId, quantity, tx);
      }

      const complete = indent.lines.every((l) => l.quantityIssued + (issued.get(l.id) ?? 0) >= l.quantityRequested);
      await repo.updateIndent(id, { status: complete ? 'ISSUED' : 'PARTLY_ISSUED', lastIssuedAt: new Date(), updatedBy: ctx.user.id }, tx, input.version);
      const units = [...issued.values()].reduce((sum, q) => sum + q, 0);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'inventory_indent', entityId: id, summary: `Issued ${units} units on indent ${indent.indentNumber}${complete ? ' (complete)' : ''}` },
        tx,
      );
    });
    return this.getIndent(ctx, id);
  },

  // The person who raised it, or the store, can stop what has not been issued yet.
  async cancelIndent(ctx: AuthedContext, id: string, input: { version: number }) {
    await prisma.$transaction(async (tx) => {
      const indent = await repo.findIndent(ctx.user.branchId, id, tx);
      if (!indent) throw notFound('Indent');
      if (indent.requestedBy !== ctx.user.id && !ctx.user.permissions.has('inventory.indents.issue')) {
        throw forbidden('Only the person who raised this indent, or the store, can cancel it.');
      }
      if (indent.status !== 'REQUESTED' && indent.status !== 'PARTLY_ISSUED') {
        throw businessRule('INDENT_CLOSED', `Indent ${indent.indentNumber} is already ${indent.status === 'ISSUED' ? 'fully issued' : 'cancelled'}.`);
      }
      assertVersion('indent', indent, input.version);
      await repo.updateIndent(id, { status: 'CANCELLED', cancelledAt: new Date(), updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'inventory_indent', entityId: id, summary: `Cancelled indent ${indent.indentNumber}` }, tx);
    });
    return this.getIndent(ctx, id);
  },
};
