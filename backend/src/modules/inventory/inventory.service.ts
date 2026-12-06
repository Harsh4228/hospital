import { auditService, diffChanges } from '../../audit/index.ts';
import { badRequest, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InventoryAdjustmentKind, InventoryAdjustmentReason, InventoryBatch, InventoryItem, InventoryMovement, InventorySupplier } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';
import { purchaseOrdersService } from './purchase-orders.service.ts';
import type {
  AdjustStockInput,
  CreateIndentInput,
  CreateItemInput,
  CreateLocationInput,
  CreatePurchaseInput,
  CreateSupplierInput,
  IssueIndentInput,
  ListBatchesQuery,
  ListIndentsQuery,
  ListItemsQuery,
  ListLocationsQuery,
  ListPurchasesQuery,
  ListSuppliersQuery,
  UpdateItemInput,
  UpdateLocationInput,
  UpdateSupplierInput,
} from './inventory.schemas.ts';

const ITEM_FIELDS = ['code', 'name', 'category', 'unit', 'reorderLevel', 'reorderQuantity', 'locationId', 'preferredSupplierId', 'isActive'] as const;
const SUPPLIER_FIELDS = ['name', 'contactPerson', 'phone', 'email', 'gstin', 'address', 'city', 'state', 'postalCode', 'paymentTermsDays', 'leadTimeDays', 'notes', 'isActive'] as const;
const LOCATION_FIELDS = ['code', 'name', 'description', 'isActive'] as const;
// Batches expiring within this many days show as "expiring soon".
export const EXPIRY_WARNING_DAYS = 30;

const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

async function hospitalToday(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
// Every row carries its tenant (hospital) and site (branch): see decision 0014.
const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

// Low stock: at or below the reorder level, when the item has one.
const isLowStock = (item: Pick<InventoryItem, 'reorderLevel' | 'quantityOnHand'>) => item.reorderLevel > 0 && item.quantityOnHand <= item.reorderLevel;

type ItemRow = InventoryItem & { location?: { id: string; name: string } | null; preferredSupplier?: { id: string; name: string } | null };

function toItem({ deletedAt: _deleted, locationId: _l, preferredSupplierId: _s, ...item }: ItemRow) {
  return { ...item, location: item.location ?? null, preferredSupplier: item.preferredSupplier ?? null, lowStock: isLowStock(item) };
}

// How much to order: the usual order quantity, or else enough to reach twice the reorder level.
export function suggestOrderQuantity(item: Pick<InventoryItem, 'reorderLevel' | 'reorderQuantity' | 'quantityOnHand'>) {
  if (item.reorderQuantity > 0) return item.reorderQuantity;
  return Math.max(item.reorderLevel * 2 - item.quantityOnHand, 1);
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

// A batch can be used up to and including its expiry date, in the hospital's time zone.
const inDate = (today: string) => (batch: Pick<InventoryBatch, 'expiryDate'>) => !batch.expiryDate || isoDate(batch.expiryDate)! >= today;

// Every item on a purchase or indent must exist in this branch and still be in use.
async function activeItems(ctx: AuthedContext, ids: string[], db: Db = prisma) {
  const items = await repo.findItemsByIds(ctx.user.branchId, [...new Set(ids)], db);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) throw businessRule('INVALID_ITEM', 'One of the items is not in this store. Choose items from the list.');
    if (!item.isActive) throw businessRule('INACTIVE_ITEM', `${item.name} is no longer in use. Reactivate it first, or choose another item.`);
  }
  return byId;
}

async function assertLocation(ctx: AuthedContext, locationId: string | null | undefined) {
  if (!locationId) return;
  const location = await repo.findLocation(ctx.user.branchId, locationId);
  if (!location || !location.isActive) throw businessRule('INVALID_LOCATION', 'Choose an active storage location from this store.');
}

async function assertSupplier(ctx: AuthedContext, supplierId: string | null | undefined) {
  if (!supplierId) return;
  const supplier = await repo.findSupplier(ctx.user.hospitalId, supplierId);
  if (!supplier || !supplier.isActive) throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier.');
}

const REASON_WORDS: Record<InventoryAdjustmentReason, string> = {
  OPENING_STOCK: 'opening stock',
  FOUND: 'found',
  RETURNED: 'returned',
  DAMAGED: 'damaged',
  EXPIRED: 'expired',
  LOST: 'lost',
  USED_NOT_RECORDED: 'used, not recorded',
  COUNT_CORRECTION: 'count correction',
  ITEM_REMOVED: 'item removed',
  OTHER: 'other',
};

// One change to stock by hand: the numbered adjustment, then one movement per batch touched.
async function recordAdjustment(
  ctx: AuthedContext,
  tx: Db,
  item: Pick<InventoryItem, 'id' | 'name' | 'unit'>,
  kind: InventoryAdjustmentKind,
  reason: InventoryAdjustmentReason,
  note: string | null,
  changes: { batchId: string; quantity: number }[],
  balanceAfter: number,
) {
  const quantityChange = changes.reduce((sum, c) => sum + c.quantity, 0);
  const adjustmentNumber = await settingsService.nextId(ctx, 'inventory_adjustment', tx);
  const adjustment = await repo.createAdjustment({ ...scope(ctx), ...stamp(ctx), adjustmentNumber, itemId: item.id, kind, reason, note, quantityChange }, tx);
  // The balance after each batch step, working back from the final balance.
  let running = balanceAfter - quantityChange;
  for (const change of changes) {
    running += change.quantity;
    await repo.createMovement(
      {
        ...scope(ctx),
        itemId: item.id,
        batchId: change.batchId,
        type: 'ADJUSTMENT',
        quantity: change.quantity,
        balanceAfter: running,
        referenceId: adjustment.id,
        referenceNumber: adjustmentNumber,
        createdBy: ctx.user.id,
      },
      tx,
    );
  }
  const verb = quantityChange >= 0 ? 'Added' : 'Removed';
  await auditService.record(
    ctx,
    {
      action: 'update',
      entity: 'inventory_item',
      entityId: item.id,
      summary: `${verb} ${Math.abs(quantityChange)} ${item.unit} of ${item.name} (${REASON_WORDS[reason]}), ${adjustmentNumber}`,
    },
    tx,
  );
  return adjustmentNumber;
}

// Alert storekeepers when stock falls to or below reorder level.
async function checkLowStock(
  ctx: AuthedContext,
  tx: Db,
  item: Pick<InventoryItem, 'id' | 'name' | 'reorderLevel'>,
  balance: number,
) {
  if (item.reorderLevel > 0 && balance <= item.reorderLevel) {
    await publish(
      ctx,
      {
        name: 'InventoryStockLow',
        itemId: item.id,
        itemName: item.name,
        currentStock: balance,
        reorderLevel: item.reorderLevel,
        branchId: ctx.user.branchId,
        hospitalId: ctx.user.hospitalId,
      },
      tx,
    );
  }
}

// Takes `quantity` out of an item: from one batch when given, else first-expiry-first.
async function takeOut(tx: Db, item: Pick<InventoryItem, 'id' | 'name' | 'unit'>, quantity: number, batchId: string | null) {
  const balance = await repo.takeStock(item.id, quantity, tx);
  if (balance === null) {
    const now = await tx.inventoryItem.findUnique({ where: { id: item.id }, select: { quantityOnHand: true } });
    throw businessRule('INSUFFICIENT_STOCK', `Only ${now?.quantityOnHand ?? 0} ${item.unit} of ${item.name} in stock.`);
  }
  if (batchId) {
    const batch = await repo.findBatch(item.id, batchId, tx);
    if (!batch) throw notFound('Batch');
    if (!(await repo.takeFromBatchIfEnough(batchId, quantity, tx))) {
      throw businessRule('INSUFFICIENT_STOCK', `That batch holds only ${batch.quantity} ${item.unit}. Remove at most that, or leave the batch empty to take from the earliest expiry.`);
    }
    return { balance, takes: [{ batchId, quantity: -quantity }] };
  }
  const takes = allocateFirstExpiry(await repo.batchesInStock(item.id, tx), quantity);
  if (!takes) throw businessRule('STOCK_MISMATCH', `The batches of ${item.name} do not add up to its stock. Ask IT to check the store records.`);
  for (const take of takes) await repo.takeFromBatch(take.batchId, take.quantity, tx);
  return { balance, takes: takes.map((t) => ({ batchId: t.batchId, quantity: -t.quantity })) };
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
    const adjustmentIds = movements.filter((m) => m.type === 'ADJUSTMENT').map((m) => m.referenceId);
    const [names, departments, adjustments] = await Promise.all([
      usersService.names(ctx, movements.map((m) => m.createdBy)),
      settingsService.departmentNames(ctx, movements.flatMap((m) => (m.departmentId ? [m.departmentId] : []))),
      repo.findAdjustments([...new Set(adjustmentIds)]),
    ]);
    const reasons = new Map(adjustments.map((a) => [a.id, a]));
    return {
      ...toItem(item),
      batches: batches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: isoDate(b.expiryDate),
        quantity: b.quantity,
        unitCostMinor: b.unitCostMinor,
        location: b.location ?? null,
        receivedAt: b.receivedAt,
      })),
      movements: movements.map((m: InventoryMovement) => ({
        id: m.id,
        type: m.type,
        quantity: m.quantity,
        balanceAfter: m.balanceAfter,
        referenceId: m.referenceId,
        referenceNumber: m.referenceNumber,
        reason: reasons.get(m.referenceId)?.reason ?? null,
        note: reasons.get(m.referenceId)?.note ?? null,
        department: m.departmentId ? { id: m.departmentId, name: departments.get(m.departmentId) ?? null } : null,
        by: m.createdBy ? { id: m.createdBy, name: names.get(m.createdBy) ?? null } : null,
        at: m.createdAt,
      })),
    };
  },

  async createItem(ctx: AuthedContext, input: CreateItemInput) {
    await Promise.all([assertLocation(ctx, input.locationId), assertSupplier(ctx, input.preferredSupplierId)]);
    const item = await prisma.$transaction(async (tx) => {
      const created = await repo.createItem({ ...input, ...scope(ctx), ...stamp(ctx) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'inventory_item', entityId: created.id, summary: `Added store item ${created.name}` }, tx);
      return created;
    });
    return toItem(item);
  },

  async updateItem(ctx: AuthedContext, id: string, input: UpdateItemInput) {
    await Promise.all([assertLocation(ctx, input.locationId), assertSupplier(ctx, input.preferredSupplierId)]);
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

  // ---- Stock adjustments ----

  // Add a batch, take some out, or correct a count; each becomes ADJ-... with a reason.
  async adjustStock(ctx: AuthedContext, id: string, input: AdjustStockInput) {
    const today = await hospitalToday(ctx);
    if (input.kind === 'ADD') {
      await assertLocation(ctx, input.locationId);
      if (input.expiryDate && input.expiryDate < today) {
        throw businessRule('EXPIRED_BATCH', `That batch expired on ${input.expiryDate}. Do not take it into stock.`);
      }
    }
    await prisma.$transaction(async (tx) => {
      const item = await repo.findItem(ctx.user.branchId, id, tx);
      if (!item) throw notFound('Item');

      if (input.kind === 'ADD') {
        if (!item.isActive) throw businessRule('INACTIVE_ITEM', `${item.name} is no longer in use. Reactivate it before adding stock.`);
        const batch = await repo.createBatch(
          {
            ...scope(ctx),
            ...stamp(ctx),
            itemId: item.id,
            batchNumber: input.batchNumber,
            expiryDate: input.expiryDate ? toDate(input.expiryDate) : null,
            quantity: input.quantity,
            unitCostMinor: input.unitCostMinor,
            locationId: input.locationId ?? item.locationId,
          },
          tx,
        );
        const balance = await repo.addStock(item.id, input.quantity, tx);
        await recordAdjustment(ctx, tx, item, 'ADD', input.reason, input.note, [{ batchId: batch.id, quantity: input.quantity }], balance);
        return;
      }

      if (input.kind === 'REMOVE') {
        const { balance, takes } = await takeOut(tx, item, input.quantity, input.batchId);
        await recordAdjustment(ctx, tx, item, 'REMOVE', input.reason, input.note, takes, balance);
        await checkLowStock(ctx, tx, item, balance);
        return;
      }

      // COUNT: what is on the shelf now, for one batch or the whole item.
      const current = input.batchId ? (await repo.findBatch(item.id, input.batchId, tx))?.quantity : item.quantityOnHand;
      if (current === undefined) throw notFound('Batch');
      const difference = input.countedQuantity - current;
      if (difference === 0) throw businessRule('NO_CHANGE', 'The count matches the stock already recorded; there is nothing to correct.');
      if (difference < 0) {
        const { balance, takes } = await takeOut(tx, item, -difference, input.batchId);
        await recordAdjustment(ctx, tx, item, 'COUNT', 'COUNT_CORRECTION', input.note, takes, balance);
        await checkLowStock(ctx, tx, item, balance);
        return;
      }
      // More than recorded: into the counted batch, or a new one for the whole-item count.
      const batchId = input.batchId
        ? (await repo.addToBatch(input.batchId, difference, tx)).id
        : (await repo.createBatch({ ...scope(ctx), ...stamp(ctx), itemId: item.id, quantity: difference, locationId: item.locationId }, tx)).id;
      const balance = await repo.addStock(item.id, difference, tx);
      await recordAdjustment(ctx, tx, item, 'COUNT', 'COUNT_CORRECTION', input.note, [{ batchId, quantity: difference }], balance);
    });
    return this.getItem(ctx, id);
  },

  // Every batch past its expiry leaves stock in one adjustment.
  async writeOffExpired(ctx: AuthedContext, id: string, input: { note: string | null }) {
    const today = toDate(await hospitalToday(ctx));
    await prisma.$transaction(async (tx) => {
      const item = await repo.findItem(ctx.user.branchId, id, tx);
      if (!item) throw notFound('Item');
      const expired = await repo.expiredBatches(item.id, today, tx);
      if (expired.length === 0) throw businessRule('NOTHING_EXPIRED', `No batch of ${item.name} has expired.`);
      const total = expired.reduce((sum, b) => sum + b.quantity, 0);
      const balance = await repo.takeStock(item.id, total, tx);
      if (balance === null) throw businessRule('STOCK_MISMATCH', `The batches of ${item.name} do not add up to its stock. Ask IT to check the store records.`);
      for (const batch of expired) await repo.takeFromBatch(batch.id, batch.quantity, tx);
      await recordAdjustment(ctx, tx, item, 'WRITE_OFF_EXPIRED', 'EXPIRED', input.note, expired.map((b) => ({ batchId: b.id, quantity: -b.quantity })), balance);
      await checkLowStock(ctx, tx, item, balance);
    });
    return this.getItem(ctx, id);
  },

  // Takes an item out of the store for good: what is left is written off, its history stays.
  async removeItem(ctx: AuthedContext, id: string, input: { version: number; note: string | null }) {
    await prisma.$transaction(async (tx) => {
      const item = await repo.findItem(ctx.user.branchId, id, tx);
      if (!item) throw notFound('Item');
      assertVersion('item', item, input.version);
      if ((await repo.countOpenIndentLines(item.id, tx)) > 0) {
        throw businessRule('ITEM_ON_OPEN_INDENT', `${item.name} is on an open indent. Issue or cancel that indent first.`);
      }
      if (item.quantityOnHand > 0) {
        const batches = await repo.batchesInStock(item.id, tx);
        const balance = await repo.takeStock(item.id, item.quantityOnHand, tx);
        if (balance === null) throw businessRule('STOCK_MISMATCH', `The stock of ${item.name} changed while removing it. Try again.`);
        for (const batch of batches) await repo.takeFromBatch(batch.id, batch.quantity, tx);
        await recordAdjustment(ctx, tx, item, 'ITEM_REMOVED', 'ITEM_REMOVED', input.note, batches.map((b) => ({ batchId: b.id, quantity: -b.quantity })), balance);
        await checkLowStock(ctx, tx, item, balance);
      }
      await repo.updateItem(item.id, { deletedAt: new Date(), isActive: false, updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(
        ctx,
        { action: 'delete', entity: 'inventory_item', entityId: item.id, summary: `Removed store item ${item.name}${item.quantityOnHand ? ` and wrote off ${item.quantityOnHand} ${item.unit}` : ''}` },
        tx,
      );
    });
  },

  // ---- Storage: overview, batches, locations ----

  async getOverview(ctx: AuthedContext) {
    const today = toDate(await hospitalToday(ctx));
    const soon = addDays(today, EXPIRY_WARNING_DAYS);
    const [byCategory, counts, candidates, expiring] = await Promise.all([
      repo.totalsByCategory(ctx.user.branchId),
      repo.overviewCounts(ctx.user.branchId, today, soon),
      repo.reorderCandidates(ctx.user.branchId),
      repo.expiringBatches(ctx.user.branchId, soon),
    ]);
    const lastCosts = await repo.lastUnitCosts(candidates.map((c) => c.id));
    const totals = byCategory.reduce((t, c) => ({ items: t.items + c.items, units: t.units + c.units, valueMinor: t.valueMinor + c.valueMinor }), {
      items: 0,
      units: 0,
      valueMinor: 0,
    });
    return {
      totals,
      byCategory,
      ...counts,
      reorder: candidates.map((item) => {
        const suggestedQuantity = suggestOrderQuantity(item);
        const lastUnitCostMinor = lastCosts.get(item.id) ?? null;
        return {
          item: { id: item.id, code: item.code, name: item.name, unit: item.unit, quantityOnHand: item.quantityOnHand },
          reorderLevel: item.reorderLevel,
          suggestedQuantity,
          preferredSupplier: item.preferredSupplier ?? null,
          lastUnitCostMinor,
          estimatedCostMinor: lastUnitCostMinor === null ? null : lastUnitCostMinor * suggestedQuantity,
        };
      }),
      expiring: expiring.map((b) => ({
        id: b.id,
        item: b.item,
        batchNumber: b.batchNumber,
        expiryDate: isoDate(b.expiryDate),
        quantity: b.quantity,
        valueMinor: b.quantity * b.unitCostMinor,
        location: b.location ?? null,
      })),
    };
  },

  async listBatches(ctx: AuthedContext, query: ListBatchesQuery) {
    const today = toDate(await hospitalToday(ctx));
    const { rows, total } = await repo.listBatches(ctx.user.branchId, query, today, addDays(today, EXPIRY_WARNING_DAYS));
    return toPage(
      rows.map((b) => ({
        id: b.id,
        item: b.item,
        batchNumber: b.batchNumber,
        expiryDate: isoDate(b.expiryDate),
        quantity: b.quantity,
        unitCostMinor: b.unitCostMinor,
        valueMinor: b.quantity * b.unitCostMinor,
        location: b.location ?? null,
        receivedAt: b.receivedAt,
      })),
      total,
      query,
    );
  },

  async listLocations(ctx: AuthedContext, query: ListLocationsQuery) {
    const { rows, total } = await repo.listLocations(ctx.user.branchId, query);
    const stock = await repo.stockByLocation(ctx.user.branchId, rows.map((r) => r.id));
    return toPage(
      rows.map((l) => ({ ...l, ...(stock.get(l.id) ?? { batches: 0, units: 0, valueMinor: 0 }) })),
      total,
      query,
    );
  },

  async createLocation(ctx: AuthedContext, input: CreateLocationInput) {
    return prisma.$transaction(async (tx) => {
      const location = await repo.createLocation({ ...input, ...scope(ctx), ...stamp(ctx) }, tx);
      await auditService.record(ctx, { action: 'create', entity: 'inventory_location', entityId: location.id, summary: `Added storage location ${location.name}` }, tx);
      return { ...location, batches: 0, units: 0, valueMinor: 0 };
    });
  },

  async updateLocation(ctx: AuthedContext, id: string, input: UpdateLocationInput) {
    const location = await prisma.$transaction(async (tx) => {
      const before = await repo.findLocation(ctx.user.branchId, id, tx);
      if (!before) throw notFound('Storage location');
      assertVersion('storage location', before, input.version);
      const { version, ...rest } = input;
      const after = await repo.updateLocation(id, { ...rest, updatedBy: ctx.user.id }, tx, version);
      const changes = diffChanges(before, after, LOCATION_FIELDS);
      if (changes) {
        const action = before.isActive === after.isActive ? 'update' : after.isActive ? 'reactivate' : 'deactivate';
        await auditService.record(ctx, { action, entity: 'inventory_location', entityId: id, summary: `Updated storage location ${after.name}`, changes }, tx);
      }
      return after;
    });
    const stock = await repo.stockByLocation(ctx.user.branchId, [id]);
    return { ...location, ...(stock.get(id) ?? { batches: 0, units: 0, valueMinor: 0 }) };
  },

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
          lines: { create: input.lines.map((l) => ({ ...scope(ctx), itemId: l.itemId, quantityRequested: l.quantity })) },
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
    const today = await hospitalToday(ctx);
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
        const usable = (await repo.batchesInStock(line.itemId, tx)).filter(inDate(today));
        const takes = allocateFirstExpiry(usable, quantity);
        if (!takes) {
          const inDateTotal = usable.reduce((sum, b) => sum + b.quantity, 0);
          throw businessRule(
            'EXPIRED_STOCK',
            `Only ${inDateTotal} ${line.item.unit} of ${line.item.name} are within expiry. Write off the expired batches, and issue at most that many now.`,
          );
        }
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
        await checkLowStock(ctx, tx, line.item, balance);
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
