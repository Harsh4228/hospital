import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InventorySupplier } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';
import { activeItems, assertLocation, hospitalToday, isoDate, scope, stamp, toDate } from './inventory.shared.ts';
import { purchaseOrdersService } from './purchase-orders.service.ts';
import type { CreatePurchaseInput, CreateSupplierInput, ListPurchasesQuery, ListSuppliersQuery, UpdateSupplierInput } from './inventory.schemas.ts';

const SUPPLIER_FIELDS = ['name', 'contactPerson', 'phone', 'email', 'gstin', 'address', 'city', 'state', 'postalCode', 'paymentTermsDays', 'leadTimeDays', 'notes', 'isActive'] as const;

export const purchasesService = {
  // ---- Suppliers ----

  async findSupplier(hospitalId: string, supplierId: string, tx: Db = prisma) {
    return repo.findSupplier(hospitalId, supplierId, tx);
  },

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

  // Stock arrives: one batch per line (at its cost, in its place), the item's stock goes up, and
  // the ledger records it.
  async createPurchase(ctx: AuthedContext, input: CreatePurchaseInput) {
    const supplier = await repo.findSupplier(ctx.user.hospitalId, input.supplierId);
    if (!supplier || !supplier.isActive) throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier.');
    const items = await activeItems(ctx, input.lines.map((l) => l.itemId));
    await Promise.all([...new Set(input.lines.map((l) => l.locationId))].map((locationId) => assertLocation(ctx, locationId)));
    const today = await hospitalToday(ctx);
    for (const line of input.lines) {
      if (line.expiryDate && line.expiryDate < today) {
        throw businessRule('EXPIRED_BATCH', `${items.get(line.itemId)!.name}${line.batchNumber ? ` batch ${line.batchNumber}` : ''} expired on ${line.expiryDate}. Do not take it into stock.`);
      }
    }

    const id = await prisma.$transaction(async (tx) => {
      // Against a purchase order: check the open quantities and move the order on, in the same
      // transaction as the stock.
      if (input.purchaseOrderId) {
        await purchaseOrdersService.receiveAgainstOrder(ctx, tx, input.purchaseOrderId, supplier.id, input.lines);
      }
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
          purchaseOrderId: input.purchaseOrderId ?? null,
          totalMinor: lines.reduce((sum, l) => sum + l.lineTotalMinor, 0),
          lines: {
            create: lines.map((l) => ({
              ...scope(ctx),
              itemId: l.itemId,
              purchaseOrderLineId: input.purchaseOrderId ? (l.purchaseOrderLineId ?? null) : null,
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
            unitCostMinor: line.unitCostMinor,
            locationId: line.locationId ?? items.get(line.itemId)!.locationId,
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
};
