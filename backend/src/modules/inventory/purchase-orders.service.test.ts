import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule, tx } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../common/events.ts', () => ({ publish: vi.fn() }));
vi.mock('../../audit/index.ts', () => ({ auditService: { record: vi.fn() }, diffChanges: vi.fn() }));
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async (_ctx: unknown, key: string) => (key === 'inventory_po' ? 'PO-26-27-00001' : key === 'inventory_return' ? 'VR-26-27-00001' : 'GRN-26-27-00001')),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('./inventory.repository.ts', () => ({
  inventoryRepository: {
    findSupplier: vi.fn(),
    findItemsByIds: vi.fn(),
    findLocation: vi.fn(),
    takeStock: vi.fn(),
    takeFromBatchIfEnough: vi.fn(),
    createMovement: vi.fn(),
    createPurchase: vi.fn(async () => ({ id: 'grn-1' })),
    findPurchase: vi.fn(async () => ({ id: 'grn-1', invoiceDate: null, createdBy: null, lines: [] })),
    createBatch: vi.fn(async () => ({ id: 'batch-new' })),
    addStock: vi.fn(async () => 30),
  },
}));
vi.mock('./purchase-orders.repository.ts', () => ({
  purchaseOrdersRepository: {
    findOrder: vi.fn(),
    createOrder: vi.fn(async () => ({ id: 'po-1' })),
    updateOrder: vi.fn(),
    replaceOrderLines: vi.fn(),
    lockOrder: vi.fn(async () => true),
    addReceivedToOrderLine: vi.fn(),
    findBatches: vi.fn(),
    createReturn: vi.fn(async () => ({ id: 'vr-1' })),
    findReturn: vi.fn(async () => ({ id: 'vr-1', supplier: { id: 'sup-1', name: 'MedSupply' }, createdBy: null, lines: [] })),
  },
}));

const { purchaseOrdersService, priceLine } = await import('./purchase-orders.service.ts');
const { inventoryService } = await import('./inventory.service.ts');
const { purchaseOrdersRepository: repo } = await import('./purchase-orders.repository.ts');
const { inventoryRepository: stock } = await import('./inventory.repository.ts');

const CREATOR = '00000000-0000-7000-8000-0000000000c1';
const store = makeCtx(['inventory.po.manage', 'inventory.returns.manage', 'inventory.purchases.create'], { id: CREATOR });
const approver = makeCtx(['inventory.po.approve']);
const gauze = { id: 'item-gauze', name: 'Gauze swab', unit: 'pack', isActive: true, quantityOnHand: 10, reorderLevel: 0, locationId: null };

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'po-1',
    poNumber: 'PO-26-27-00001',
    supplierId: 'sup-1',
    supplier: { id: 'sup-1', name: 'MedSupply' },
    status: 'DRAFT',
    expectedDate: null,
    createdBy: CREATOR,
    version: 2,
    totalMinor: 0,
    lines: [{ id: 'pol-1', itemId: gauze.id, quantityOrdered: 20, quantityReceived: 5, item: gauze }],
    purchases: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(stock.findSupplier).mockResolvedValue({ id: 'sup-1', name: 'MedSupply', isActive: true } as never);
  vi.mocked(stock.findItemsByIds).mockResolvedValue([gauze] as never);
});

describe('priceLine', () => {
  it('adds tax in basis points, rounded to the paisa', () => {
    expect(priceLine(3, 3333, 1200)).toEqual({ lineSubtotalMinor: 9999, lineTaxMinor: 1200, lineTotalMinor: 11199 });
  });
});

describe('purchase order workflow', () => {
  it('drafts an order with its number and totals', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order() as never);
    await purchaseOrdersService.createOrder(store, { supplierId: 'sup-1', expectedDate: null, notes: null, lines: [{ itemId: gauze.id, quantity: 10, unitRateMinor: 1000, taxRateBasisPoints: 1800 }] });
    expect(vi.mocked(repo.createOrder).mock.calls[0]![0]).toMatchObject({ poNumber: 'PO-26-27-00001', subtotalMinor: 10000, taxMinor: 1800, totalMinor: 11800 });
  });

  it('edits only a draft', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'SUBMITTED' }) as never);
    const input = { version: 2, supplierId: 'sup-1', expectedDate: null, notes: null, lines: [{ itemId: gauze.id, quantity: 1, unitRateMinor: 1, taxRateBasisPoints: 0 }] };
    await expect(purchaseOrdersService.updateOrder(store, 'po-1', input)).rejects.toMatchObject({ code: 'PO_WRONG_STATUS' });
  });

  it('refuses a stale edit', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order() as never);
    const input = { version: 1, supplierId: 'sup-1', expectedDate: null, notes: null, lines: [{ itemId: gauze.id, quantity: 1, unitRateMinor: 1, taxRateBasisPoints: 0 }] };
    await expect(purchaseOrdersService.updateOrder(store, 'po-1', input)).rejects.toMatchObject({ code: 'STALE_RECORD' });
  });

  it('does not let the creator approve their own order', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'SUBMITTED' }) as never);
    await expect(purchaseOrdersService.decideOrder(makeCtx(['inventory.po.approve'], { id: CREATOR }), 'po-1', { version: 2, approve: true })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets someone else approve a submitted order', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'SUBMITTED' }) as never);
    await purchaseOrdersService.decideOrder(approver, 'po-1', { version: 2, approve: true });
    expect(vi.mocked(repo.updateOrder).mock.calls[0]![1]).toMatchObject({ status: 'APPROVED', approvedBy: approver.user.id });
  });

  it('records the reason on a rejection', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'SUBMITTED' }) as never);
    await purchaseOrdersService.decideOrder(approver, 'po-1', { version: 2, approve: false, reason: 'Too costly' });
    expect(vi.mocked(repo.updateOrder).mock.calls[0]![1]).toMatchObject({ status: 'REJECTED', rejectionReason: 'Too costly' });
  });

  it('cannot cancel once goods have arrived', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'PARTIALLY_RECEIVED' }) as never);
    await expect(purchaseOrdersService.cancelOrder(store, 'po-1', { version: 2, reason: null })).rejects.toMatchObject({ code: 'PO_WRONG_STATUS' });
  });
});

describe('goods received against a purchase order', () => {
  const grn = (quantity: number) => ({
    supplierId: 'sup-1',
    supplierInvoiceNumber: null,
    invoiceDate: null,
    note: null,
    purchaseOrderId: 'po-1',
    lines: [{ itemId: gauze.id, purchaseOrderLineId: 'pol-1', batchNumber: null, expiryDate: null, quantity, unitCostMinor: 1000, locationId: null }],
  });

  it('refuses more than is still open on the order line', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'APPROVED' }) as never);
    await expect(inventoryService.createPurchase(store, grn(16))).rejects.toMatchObject({ code: 'MORE_THAN_ORDERED' });
    expect(stock.addStock).not.toHaveBeenCalled();
  });

  it('receives the rest, closes the order, and raises stock in the same transaction', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'PARTIALLY_RECEIVED' }) as never);
    await inventoryService.createPurchase(store, grn(15));
    expect(repo.lockOrder).toHaveBeenCalledWith('po-1', 2, expect.objectContaining({ status: 'RECEIVED' }), tx);
    expect(repo.addReceivedToOrderLine).toHaveBeenCalledWith('pol-1', 15, tx);
    expect(stock.addStock).toHaveBeenCalledWith(gauze.id, 15, tx);
    expect(vi.mocked(stock.createPurchase).mock.calls[0]![0]).toMatchObject({ purchaseOrderId: 'po-1' });
  });

  it('marks a part delivery as partially received', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'APPROVED' }) as never);
    await inventoryService.createPurchase(store, grn(5));
    expect(repo.lockOrder).toHaveBeenCalledWith('po-1', 2, expect.objectContaining({ status: 'PARTIALLY_RECEIVED' }), tx);
  });

  it('refuses an order that is not approved', async () => {
    vi.mocked(repo.findOrder).mockResolvedValue(order({ status: 'SUBMITTED' }) as never);
    await expect(inventoryService.createPurchase(store, grn(1))).rejects.toMatchObject({ code: 'PO_WRONG_STATUS' });
  });
});

describe('vendor returns', () => {
  const batch = { id: 'batch-1', itemId: gauze.id, batchNumber: 'B1', quantity: 8, unitCostMinor: 500, item: gauze };
  const input = { supplierId: 'sup-1', reason: 'DAMAGED' as const, note: null, lines: [{ batchId: 'batch-1', quantity: 3 }] };

  it('takes stock out of the batch and records the return at cost', async () => {
    vi.mocked(repo.findBatches).mockResolvedValue([batch] as never);
    vi.mocked(stock.takeStock).mockResolvedValue(7);
    vi.mocked(stock.takeFromBatchIfEnough).mockResolvedValue(true);
    await purchaseOrdersService.createReturn(store, input);
    expect(vi.mocked(repo.createReturn).mock.calls[0]![0]).toMatchObject({ returnNumber: 'VR-26-27-00001', totalMinor: 1500 });
    expect(vi.mocked(stock.createMovement).mock.calls[0]![0]).toMatchObject({ type: 'RETURN', quantity: -3, balanceAfter: 7, referenceNumber: 'VR-26-27-00001' });
  });

  it('refuses to return more than the batch holds', async () => {
    vi.mocked(repo.findBatches).mockResolvedValue([batch] as never);
    vi.mocked(stock.takeStock).mockResolvedValue(7);
    vi.mocked(stock.takeFromBatchIfEnough).mockResolvedValue(false);
    await expect(purchaseOrdersService.createReturn(store, input)).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  });
});
