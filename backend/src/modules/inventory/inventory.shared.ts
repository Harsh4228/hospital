import { businessRule } from '../../common/errors.ts';
import { publish } from '../../common/events.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { todayIn } from '../../common/time-zone.ts';
import { prisma, type Db } from '../../database/client.ts';
import type { InventoryBatch, InventoryItem } from '../../database/generated/client.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';

// Helpers shared by the inventory sub-services (stock, purchases, indents).
// Batches expiring within this many days show as "expiring soon".
export const EXPIRY_WARNING_DAYS = 30;

export const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
export const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

export async function hospitalToday(ctx: AuthedContext) {
  const { timezone } = await settingsService.getHospitalSummary(ctx.user.hospitalId);
  return todayIn(timezone);
}

export const stamp = (ctx: AuthedContext) => ({ createdBy: ctx.user.id, updatedBy: ctx.user.id });
// Every row carries its tenant (hospital) and site (branch): see decision 0014.
export const scope = (ctx: AuthedContext) => ({ hospitalId: ctx.user.hospitalId, branchId: ctx.user.branchId });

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
export const inDate = (today: string) => (batch: Pick<InventoryBatch, 'expiryDate'>) => !batch.expiryDate || isoDate(batch.expiryDate)! >= today;

// Every item on a purchase or indent must exist in this branch and still be in use.
export async function activeItems(ctx: AuthedContext, ids: string[], db: Db = prisma) {
  const items = await repo.findItemsByIds(ctx.user.branchId, [...new Set(ids)], db);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) throw businessRule('INVALID_ITEM', 'One of the items is not in this store. Choose items from the list.');
    if (!item.isActive) throw businessRule('INACTIVE_ITEM', `${item.name} is no longer in use. Reactivate it first, or choose another item.`);
  }
  return byId;
}

export async function assertLocation(ctx: AuthedContext, locationId: string | null | undefined) {
  if (!locationId) return;
  const location = await repo.findLocation(ctx.user.branchId, locationId);
  if (!location || !location.isActive) throw businessRule('INVALID_LOCATION', 'Choose an active storage location from this store.');
}

export async function assertSupplier(ctx: AuthedContext, supplierId: string | null | undefined) {
  if (!supplierId) return;
  const supplier = await repo.findSupplier(ctx.user.hospitalId, supplierId);
  if (!supplier || !supplier.isActive) throw businessRule('INVALID_SUPPLIER', 'Choose an active supplier.');
}

// Alert storekeepers when stock falls to or below reorder level.
export async function checkLowStock(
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
