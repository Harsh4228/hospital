import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCtx } from '../../test/context.ts';
import { mockDbModule } from '../../test/mock-db.ts';

vi.mock('../../database/client.ts', () => mockDbModule());
vi.mock('../../audit/index.ts', async () => {
  const actual = await vi.importActual<typeof import('../../audit/audit.service.ts')>('../../audit/audit.service.ts');
  return { auditService: { record: vi.fn() }, diffChanges: actual.diffChanges };
});
vi.mock('../settings/index.ts', () => ({
  settingsService: {
    getDepartment: vi.fn(),
    departmentNames: vi.fn(async () => new Map()),
    getHospitalSummary: vi.fn(async () => ({ timezone: 'Asia/Kolkata' })),
    nextId: vi.fn(async (_ctx: unknown, key: string) => (key === 'inventory_purchase' ? 'GRN-26-27-00001' : 'IND-26-27-00001')),
  },
}));
vi.mock('../auth/index.ts', () => ({ usersService: { names: vi.fn(async () => new Map()) } }));
vi.mock('./inventory.repository.ts', () => ({
  inventoryRepository: {
    findItem: vi.fn(),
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

const { inventoryService, allocateFirstExpiry } = await import('./inventory.service.ts');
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
    lines: [{ itemId: gauze.id, batchNumber: 'B12', expiryDate: '2099-01-31', quantity: 20, unitCostMinor: 4500 }],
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
