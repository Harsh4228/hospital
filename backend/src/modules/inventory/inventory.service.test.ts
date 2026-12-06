import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getDepartment: vi.fn(),
    departmentNames: vi.fn(async () => new Map()),
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async (_ctx: unknown, key: string) =>
      key === 'inventory_purchase' ? 'GRN-26-27-00001' : key === 'inventory_indent' ? 'IND-26-27-00001' : 'ADJ-26-27-00001',
    ),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('./inventory.repository.ts', () => ({
  inventoryRepository: {
    findItem: vi.fn(),
    findBatch: vi.fn(),
    takeFromBatchIfEnough: vi.fn(),
    addToBatch: vi.fn(),
    expiredBatches: vi.fn(),
    countOpenIndentLines: vi.fn(async () => 0),
    updateItem: vi.fn(),
    createAdjustment: vi.fn(async () => ({ id: 'adj-1' })),
    recentMovements: vi.fn(async () => []),
    findAdjustments: vi.fn(async () => []),
    findLocation: vi.fn(),
    findItemsByIds: vi.fn(),
    findSupplier: vi.fn(),
    createPurchase: vi.fn(async () => ({ id: 'purchase-1' })),
    findPurchase: vi.fn(async () => ({ id: 'purchase-1', invoiceDate: null, createdBy: null, lines: [] })),
    createBatch: vi.fn(async () => ({ id: 'batch-new' })),
    addStock: vi.fn(),
    takeStock: vi.fn(),
    batchesInStock: vi.fn(),
    takeFromBatch: vi.fn(),
    createMovement: vi.fn(),
    findIndent: vi.fn(),
    updateIndent: vi.fn(),
    addIssuedToLine: vi.fn(),
  },
}));

const { inventoryService, allocateFirstExpiry, suggestOrderQuantity } = await import('./inventory.service.ts');
const { inventoryRepository: repo } = await import('./inventory.repository.ts');

const store = makeCtx(['inventory.read', 'inventory.purchases.create', 'inventory.indents.issue']);
const gauze = { id: 'item-gauze', name: 'Gauze swab', unit: 'pack', isActive: true, quantityOnHand: 10 };

function indent(overrides: Record<string, unknown> = {}) {
  return {
    id: 'indent-1',
    indentNumber: 'IND-26-27-00001',
    departmentId: 'dept-1',
    status: 'REQUESTED',
    requestedBy: 'nurse-1',
    version: 3,
    lines: [{ id: 'line-1', itemId: gauze.id, quantityRequested: 8, quantityIssued: 0, item: gauze }],
    ...overrides,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('allocateFirstExpiry', () => {
  it('takes from the earliest-expiring batch first, then the next', () => {
    expect(allocateFirstExpiry([{ id: 'b1', quantity: 3 }, { id: 'b2', quantity: 10 }], 5)).toEqual([
      { batchId: 'b1', quantity: 3 },
      { batchId: 'b2', quantity: 2 },
    ]);
  });

  it('is null when the batches cannot cover the quantity', () => {
    expect(allocateFirstExpiry([{ id: 'b1', quantity: 3 }], 4)).toBeNull();
  });
});

describe('inventoryService.createPurchase', () => {
  const input = {
    supplierId: 'supplier-1',
    supplierInvoiceNumber: 'INV-77',
    invoiceDate: null,
    note: null,
    purchaseOrderId: null,
    lines: [{ itemId: gauze.id, purchaseOrderLineId: null, batchNumber: 'B12', expiryDate: '2099-01-31', quantity: 20, unitCostMinor: 4500, locationId: null }],
  };

  beforeEach(() => {
    vi.mocked(repo.findSupplier).mockResolvedValue({ id: 'supplier-1', name: 'MedSupply', isActive: true } as never);
    vi.mocked(repo.findItemsByIds).mockResolvedValue([gauze] as never);
    vi.mocked(repo.addStock).mockResolvedValue(30);
  });

  it('records the batch, raises stock, writes the movement and totals the cost', async () => {
    await inventoryService.createPurchase(store, input);
    expect(vi.mocked(repo.createPurchase).mock.calls[0]![0]).toMatchObject({ purchaseNumber: 'GRN-26-27-00001', totalMinor: 90000 });
    expect(vi.mocked(repo.createBatch).mock.calls[0]![0]).toMatchObject({ itemId: gauze.id, batchNumber: 'B12', quantity: 20, purchaseId: 'purchase-1' });
    expect(repo.addStock).toHaveBeenCalledWith(gauze.id, 20, expect.anything());
    expect(vi.mocked(repo.createMovement).mock.calls[0]![0]).toMatchObject({ type: 'RECEIPT', quantity: 20, balanceAfter: 30, referenceNumber: 'GRN-26-27-00001' });
  });

  it('refuses an inactive supplier', async () => {
    vi.mocked(repo.findSupplier).mockResolvedValue({ id: 'supplier-1', name: 'Old', isActive: false } as never);
    await expect(inventoryService.createPurchase(store, input)).rejects.toMatchObject({ code: 'INVALID_SUPPLIER' });
  });

  it('refuses a batch that has already expired', async () => {
    const expired = { ...input, lines: [{ ...input.lines[0]!, expiryDate: '2020-01-01' }] };
    await expect(inventoryService.createPurchase(store, expired)).rejects.toMatchObject({ code: 'EXPIRED_BATCH' });
    expect(repo.createPurchase).not.toHaveBeenCalled();
  });
});

describe('inventoryService.issueIndent', () => {
  beforeEach(() => {
    vi.mocked(repo.findIndent).mockResolvedValue(indent() as never);
  });

  it('issues from the earliest-expiring batches and closes a fully issued indent', async () => {
    vi.mocked(repo.takeStock).mockResolvedValue(2);
    vi.mocked(repo.batchesInStock).mockResolvedValue([{ id: 'b-soon', quantity: 5 }, { id: 'b-later', quantity: 5 }] as never);

    await inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 8 }] });

    expect(repo.takeFromBatch).toHaveBeenNthCalledWith(1, 'b-soon', 5, expect.anything());
    expect(repo.takeFromBatch).toHaveBeenNthCalledWith(2, 'b-later', 3, expect.anything());
    const movements = vi.mocked(repo.createMovement).mock.calls.map(([m]) => [m.quantity, m.balanceAfter]);
    expect(movements).toEqual([[-5, 5], [-3, 2]]);
    expect(vi.mocked(repo.updateIndent).mock.calls[0]![1]).toMatchObject({ status: 'ISSUED' });
  });

  it('leaves the indent partly issued when some is still to come', async () => {
    vi.mocked(repo.takeStock).mockResolvedValue(7);
    vi.mocked(repo.batchesInStock).mockResolvedValue([{ id: 'b1', quantity: 10 }] as never);
    await inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 3 }] });
    expect(vi.mocked(repo.updateIndent).mock.calls[0]![1]).toMatchObject({ status: 'PARTLY_ISSUED' });
  });

  it('refuses more than was asked for', async () => {
    await expect(inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 9 }] })).rejects.toMatchObject({
      code: 'MORE_THAN_REQUESTED',
    });
    expect(repo.takeStock).not.toHaveBeenCalled();
  });

  it('refuses more than is in stock, and says how much there is', async () => {
    vi.mocked(repo.takeStock).mockResolvedValue(null);
    vi.mocked(repo.findItem).mockResolvedValue({ ...gauze, quantityOnHand: 4 } as never);
    await expect(inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 8 }] })).rejects.toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      message: expect.stringContaining('Only 4 pack'),
    });
    expect(repo.createMovement).not.toHaveBeenCalled();
  });

  it('skips batches past their expiry in the hospital time zone, and refuses if the rest cannot cover', async () => {
    // 01:30 on 13 Nov in India, still 12 Nov in UTC: a batch that expired on 12 Nov is out of date.
    vi.useFakeTimers({ now: new Date('2026-11-12T20:00:00Z'), toFake: ['Date'] });
    try {
      vi.mocked(repo.takeStock).mockResolvedValue(2);
      const batches = [{ id: 'b-expired', quantity: 5, expiryDate: new Date('2026-11-12T00:00:00Z') }, { id: 'b-good', quantity: 10, expiryDate: new Date('2026-11-13T00:00:00Z') }];
      vi.mocked(repo.batchesInStock).mockResolvedValue(batches as never);
      await inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 8 }] });
      expect(repo.takeFromBatch).toHaveBeenCalledTimes(1);
      expect(repo.takeFromBatch).toHaveBeenCalledWith('b-good', 8, expect.anything());

      vi.mocked(repo.batchesInStock).mockResolvedValue([batches[0], { ...batches[1], quantity: 6 }] as never);
      await expect(inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 8 }] })).rejects.toMatchObject({
        code: 'EXPIRED_STOCK',
        message: expect.stringContaining('Only 6 pack'),
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses an indent that is already closed', async () => {
    vi.mocked(repo.findIndent).mockResolvedValue(indent({ status: 'CANCELLED' }) as never);
    await expect(inventoryService.issueIndent(store, 'indent-1', { version: 3, lines: [{ lineId: 'line-1', quantity: 1 }] })).rejects.toMatchObject({
      code: 'INDENT_CLOSED',
    });
  });

  it('refuses a stale version', async () => {
    await expect(inventoryService.issueIndent(store, 'indent-1', { version: 2, lines: [{ lineId: 'line-1', quantity: 1 }] })).rejects.toMatchObject({
      code: 'STALE_RECORD',
    });
  });
});

describe('inventoryService.cancelIndent', () => {
  it('lets the person who raised it cancel', async () => {
    vi.mocked(repo.findIndent).mockResolvedValue(indent({ requestedBy: 'nurse-1' }) as never);
    const nurse = makeCtx(['inventory.indents.create'], { id: 'nurse-1' });
    await inventoryService.cancelIndent(nurse, 'indent-1', { version: 3 });
    expect(vi.mocked(repo.updateIndent).mock.calls[0]![1]).toMatchObject({ status: 'CANCELLED' });
  });

  it('does not let another department member cancel it', async () => {
    vi.mocked(repo.findIndent).mockResolvedValue(indent({ requestedBy: 'nurse-1' }) as never);
    const otherNurse = makeCtx(['inventory.indents.create'], { id: 'nurse-2' });
    await expect(inventoryService.cancelIndent(otherNurse, 'indent-1', { version: 3 })).rejects.toMatchObject({ status: 403 });
  });
});

describe('suggestOrderQuantity', () => {
  it('uses the usual order quantity when there is one', () => {
    expect(suggestOrderQuantity({ reorderLevel: 10, reorderQuantity: 50, quantityOnHand: 3 })).toBe(50);
  });

  it('otherwise tops up to twice the reorder level', () => {
    expect(suggestOrderQuantity({ reorderLevel: 10, reorderQuantity: 0, quantityOnHand: 3 })).toBe(17);
  });
});

describe('inventoryService.adjustStock', () => {
  const adjuster = makeCtx(['inventory.stock.adjust']);
  const item = { ...gauze, quantityOnHand: 10, locationId: 'loc-main', location: null, preferredSupplier: null, batches: [] };

  beforeEach(() => {
    vi.mocked(repo.findItem).mockResolvedValue(item as never);
    vi.mocked(repo.batchesInStock).mockResolvedValue([] as never);
  });

  it("adds a new batch at the item's usual place, with an ADJ record and its reason", async () => {
    vi.mocked(repo.addStock).mockResolvedValue(15);
    await inventoryService.adjustStock(adjuster, gauze.id, {
      kind: 'ADD', reason: 'OPENING_STOCK', quantity: 5, batchNumber: 'OPEN-1', expiryDate: null, unitCostMinor: 1200, locationId: null, note: null,
    });
    expect(vi.mocked(repo.createBatch).mock.calls[0]![0]).toMatchObject({ quantity: 5, unitCostMinor: 1200, locationId: 'loc-main' });
    expect(vi.mocked(repo.createAdjustment).mock.calls[0]![0]).toMatchObject({ kind: 'ADD', reason: 'OPENING_STOCK', quantityChange: 5, adjustmentNumber: 'ADJ-26-27-00001' });
    expect(vi.mocked(repo.createMovement).mock.calls[0]![0]).toMatchObject({ type: 'ADJUSTMENT', quantity: 5, balanceAfter: 15 });
  });

  it('removes from the chosen batch and refuses more than it holds', async () => {
    vi.mocked(repo.takeStock).mockResolvedValue(7);
    vi.mocked(repo.findBatch).mockResolvedValue({ id: 'b1', quantity: 2 } as never);
    vi.mocked(repo.takeFromBatchIfEnough).mockResolvedValue(false);
    await expect(
      inventoryService.adjustStock(adjuster, gauze.id, { kind: 'REMOVE', reason: 'DAMAGED', quantity: 3, batchId: 'b1', note: null }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  });

  it('corrects a short count by taking the difference out', async () => {
    vi.mocked(repo.takeStock).mockResolvedValue(8);
    vi.mocked(repo.batchesInStock).mockResolvedValue([{ id: 'b1', quantity: 10 }] as never);
    await inventoryService.adjustStock(adjuster, gauze.id, { kind: 'COUNT', countedQuantity: 8, batchId: null, note: null });
    expect(repo.takeStock).toHaveBeenCalledWith(gauze.id, 2, expect.anything());
    expect(vi.mocked(repo.createAdjustment).mock.calls[0]![0]).toMatchObject({ kind: 'COUNT', reason: 'COUNT_CORRECTION', quantityChange: -2 });
  });

  it('corrects a higher count by adding a batch for the difference', async () => {
    vi.mocked(repo.addStock).mockResolvedValue(13);
    await inventoryService.adjustStock(adjuster, gauze.id, { kind: 'COUNT', countedQuantity: 13, batchId: null, note: null });
    expect(vi.mocked(repo.createBatch).mock.calls[0]![0]).toMatchObject({ quantity: 3 });
    expect(vi.mocked(repo.createAdjustment).mock.calls[0]![0]).toMatchObject({ quantityChange: 3 });
  });

  it('says there is nothing to correct when the count matches', async () => {
    await expect(inventoryService.adjustStock(adjuster, gauze.id, { kind: 'COUNT', countedQuantity: 10, batchId: null, note: null })).rejects.toMatchObject({
      code: 'NO_CHANGE',
    });
  });

  it('writes off every expired batch in one adjustment', async () => {
    vi.mocked(repo.expiredBatches).mockResolvedValue([{ id: 'old-1', quantity: 2 }, { id: 'old-2', quantity: 1 }] as never);
    vi.mocked(repo.takeStock).mockResolvedValue(7);
    await inventoryService.writeOffExpired(adjuster, gauze.id, { note: null });
    expect(repo.takeStock).toHaveBeenCalledWith(gauze.id, 3, expect.anything());
    expect(vi.mocked(repo.createAdjustment).mock.calls[0]![0]).toMatchObject({ kind: 'WRITE_OFF_EXPIRED', reason: 'EXPIRED', quantityChange: -3 });
  });
  it('publishes InventoryStockLow when stock falls to or below reorder level', async () => {
    const { publish } = await import('../../common/events.ts');
    vi.mocked(repo.findItem).mockResolvedValue({ ...gauze, reorderLevel: 5, quantityOnHand: 6 } as never);
    vi.mocked(repo.batchesInStock).mockResolvedValue([{ id: 'b1', quantity: 6 }] as never);
    vi.mocked(repo.takeStock).mockResolvedValue(4); // 4 <= 5 (reorderLevel)
    await inventoryService.adjustStock(adjuster, gauze.id, { kind: 'REMOVE', quantity: 2, batchId: null, reason: 'DAMAGED', note: 'Broken' });
    expect(publish).toHaveBeenCalledWith(
      adjuster,
      expect.objectContaining({
        name: 'InventoryStockLow',
        itemId: gauze.id,
        currentStock: 4,
        reorderLevel: 5,
      }),
      expect.anything(),
    );
  });
});

describe('inventoryService.removeItem', () => {
  const manager = makeCtx(['inventory.items.manage']);

  it('refuses while the item is on an open indent', async () => {
    vi.mocked(repo.findItem).mockResolvedValue({ ...gauze, version: 2 } as never);
    vi.mocked(repo.countOpenIndentLines).mockResolvedValue(1);
    await expect(inventoryService.removeItem(manager, gauze.id, { version: 2, note: null })).rejects.toMatchObject({ code: 'ITEM_ON_OPEN_INDENT' });
  });

  it('writes off what is left and keeps the item as removed', async () => {
    vi.mocked(repo.findItem).mockResolvedValue({ ...gauze, quantityOnHand: 4, version: 2 } as never);
    vi.mocked(repo.countOpenIndentLines).mockResolvedValue(0);
    vi.mocked(repo.batchesInStock).mockResolvedValue([{ id: 'b1', quantity: 4 }] as never);
    vi.mocked(repo.takeStock).mockResolvedValue(0);
    await inventoryService.removeItem(manager, gauze.id, { version: 2, note: 'No longer stocked' });
    expect(vi.mocked(repo.createAdjustment).mock.calls[0]![0]).toMatchObject({ kind: 'ITEM_REMOVED', quantityChange: -4 });
    expect(vi.mocked(repo.updateItem).mock.calls[0]![1]).toMatchObject({ isActive: false, deletedAt: expect.any(Date) });
  });
});
