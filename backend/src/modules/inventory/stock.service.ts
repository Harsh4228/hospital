import { auditService, diffChanges } from '../../audit/index.ts';
import { businessRule, notFound } from '../../common/errors.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import { toPage } from '../../common/pagination.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InventoryAdjustmentKind, InventoryAdjustmentReason, InventoryItem, InventoryMovement } from '../../database/generated/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';
import { addDays, allocateFirstExpiry, assertLocation, assertSupplier, checkLowStock, EXPIRY_WARNING_DAYS, hospitalToday, isoDate, scope, stamp, toDate } from './inventory.shared.ts';
import type {
  AdjustStockInput,
  CreateItemInput,
  CreateLocationInput,
  ListBatchesQuery,
  ListItemsQuery,
  ListLocationsQuery,
  UpdateItemInput,
  UpdateLocationInput,
} from './inventory.schemas.ts';

const ITEM_FIELDS = ['code', 'name', 'category', 'unit', 'reorderLevel', 'reorderQuantity', 'locationId', 'preferredSupplierId', 'isActive'] as const;
const LOCATION_FIELDS = ['code', 'name', 'description', 'isActive'] as const;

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

export const stockService = {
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
};
