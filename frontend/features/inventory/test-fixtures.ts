// Test data for the inventory feature's tests, shaped like the API's responses.
import { todayIn } from "@/shared/lib/format";
import type { PurchaseOrderDetail } from "./po-types";
import type { InventoryBatch, InventoryItemDetail, StockOverview } from "./types";

// "YYYY-MM-DD", `days` from today in the test hospital's time zone (Asia/Kolkata).
export function dayFromToday(days: number) {
  const today = new Date(`${todayIn("Asia/Kolkata")}T00:00:00Z`);
  return new Date(today.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

export function batch(overrides: Partial<InventoryBatch> = {}): InventoryBatch {
  return {
    id: "batch-1",
    batchNumber: "GZ-001",
    expiryDate: dayFromToday(200),
    quantity: 40,
    unitCostMinor: 1250,
    location: { id: "loc-1", name: "Main store, rack 1" },
    receivedAt: "2026-10-01T04:30:00Z",
    ...overrides,
  };
}

export function itemDetail(overrides: Partial<InventoryItemDetail> = {}): InventoryItemDetail {
  return {
    id: "item-1",
    code: "GAUZE-10",
    name: "Gauze swab 10 cm",
    category: "CONSUMABLE",
    unit: "pack",
    reorderLevel: 20,
    reorderQuantity: 100,
    quantityOnHand: 40,
    lowStock: false,
    location: { id: "loc-1", name: "Main store, rack 1" },
    preferredSupplier: { id: "sup-1", name: "MedSupply Traders" },
    isActive: true,
    version: 3,
    createdAt: "2026-09-01T04:30:00Z",
    updatedAt: "2026-10-01T04:30:00Z",
    batches: [batch()],
    movements: [],
    ...overrides,
  };
}

export function purchaseOrder(overrides: Partial<PurchaseOrderDetail> = {}): PurchaseOrderDetail {
  return {
    id: "po-1",
    poNumber: "PO-26-27-00001",
    supplier: { id: "sup-1", name: "MedSupply Traders" },
    status: "APPROVED",
    expectedDate: null,
    notes: null,
    subtotalMinor: 25000,
    taxMinor: 4500,
    totalMinor: 29500,
    createdBy: { id: "user-store", name: "Store keeper" },
    createdAt: "2026-11-01T04:30:00Z",
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    rejectedBy: null,
    rejectedAt: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
    version: 3,
    lines: [
      {
        id: "pol-1",
        item: { id: "item-1", code: "GAUZE-10", name: "Gauze swab 10 cm", unit: "pack", quantityOnHand: 40 },
        quantityOrdered: 20,
        quantityReceived: 8,
        quantityOpen: 12,
        unitRateMinor: 1250,
        taxRateBasisPoints: 1800,
        lineSubtotalMinor: 25000,
        lineTaxMinor: 4500,
        lineTotalMinor: 29500,
      },
    ],
    receipts: [],
    ...overrides,
  };
}

export function overview(overrides: Partial<StockOverview> = {}): StockOverview {
  return {
    totals: { items: 12, units: 940, valueMinor: 4_56_789_00 },
    byCategory: [
      { category: "CONSUMABLE", items: 9, units: 900, valueMinor: 3_00_000_00 },
      { category: "LINEN", items: 3, units: 40, valueMinor: 1_56_789_00 },
    ],
    outOfStock: 1,
    needToOrder: 1,
    expired: 0,
    expiringSoon: 1,
    reorder: [
      {
        item: { id: "item-2", code: "GLOVE-M", name: "Gloves, medium", unit: "box", quantityOnHand: 4 },
        reorderLevel: 10,
        suggestedQuantity: 26,
        preferredSupplier: { id: "sup-1", name: "MedSupply Traders" },
        lastUnitCostMinor: 25000,
        estimatedCostMinor: 6_50_000,
      },
    ],
    expiring: [
      {
        id: "batch-9",
        item: { id: "item-1", code: "GAUZE-10", name: "Gauze swab 10 cm", unit: "pack", quantityOnHand: 40 },
        batchNumber: "GZ-009",
        expiryDate: dayFromToday(10),
        quantity: 15,
        valueMinor: 18750,
        location: { id: "loc-1", name: "Main store, rack 1" },
      },
    ],
    ...overrides,
  };
}
