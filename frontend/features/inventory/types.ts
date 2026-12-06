// Response types of the inventory module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const INVENTORY_CATEGORIES = ["CONSUMABLE", "SURGICAL_INSTRUMENT", "LINEN", "EQUIPMENT", "OTHER"] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  CONSUMABLE: "Consumable",
  SURGICAL_INSTRUMENT: "Surgical instrument",
  LINEN: "Linen",
  EQUIPMENT: "Equipment",
  OTHER: "Other",
};

export const INDENT_STATUSES = ["REQUESTED", "PARTLY_ISSUED", "ISSUED", "CANCELLED"] as const;
export type IndentStatus = (typeof INDENT_STATUSES)[number];

// Design system tones: planned = info, needs attention = warning, done = success, inactive = neutral.
export const INDENT_STATUS: Record<IndentStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Requested", tone: "info" },
  PARTLY_ISSUED: { label: "Part issued", tone: "warning" },
  ISSUED: { label: "Issued", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export type Ref = { id: string; name: string };

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  reorderLevel: number;
  reorderQuantity: number;
  quantityOnHand: number;
  lowStock: boolean;
  location: Ref | null;
  preferredSupplier: Ref | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryBatch {
  id: string;
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number;
  unitCostMinor: number;
  location: Ref | null;
  receivedAt: string;
}

export interface StockMovement {
  id: string;
  type: "RECEIPT" | "ISSUE" | "ADJUSTMENT";
  quantity: number;
  balanceAfter: number;
  referenceId: string;
  referenceNumber: string;
  reason: AdjustmentReason | null;
  note: string | null;
  department: { id: string; name: string | null } | null;
  by: { id: string; name: string | null } | null;
  at: string;
}

export interface InventoryItemDetail extends InventoryItem {
  batches: InventoryBatch[];
  movements: StockMovement[];
}

export interface InventoryItemRef {
  id: string;
  code: string;
  name: string;
  unit: string;
  quantityOnHand: number;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  paymentTermsDays: number | null;
  leadTimeDays: number | null;
  notes: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseSummary {
  id: string;
  purchaseNumber: string;
  supplier: { id: string; name: string };
  supplierInvoiceNumber: string | null;
  invoiceDate: string | null;
  receivedAt: string;
  totalMinor: number;
  note: string | null;
  lineCount: number;
}

export interface PurchaseLine {
  id: string;
  item: InventoryItemRef;
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number;
  unitCostMinor: number;
  lineTotalMinor: number;
}

export interface PurchaseDetail {
  id: string;
  purchaseNumber: string;
  supplier: { id: string; name: string };
  supplierInvoiceNumber: string | null;
  invoiceDate: string | null;
  receivedAt: string;
  totalMinor: number;
  note: string | null;
  receivedBy: { id: string; name: string | null } | null;
  // Set when the receipt was made against a purchase order.
  purchaseOrderId?: string | null;
  purchaseOrder?: { id?: string; poNumber?: string } | null;
  lines: PurchaseLine[];
}

export interface IndentSummary {
  id: string;
  indentNumber: string;
  department: { id: string; name: string | null };
  status: IndentStatus;
  note: string | null;
  requestedAt: string;
  requestedBy: string;
  requestedByName: string | null;
  lastIssuedAt: string | null;
  cancelledAt: string | null;
  version: number;
  lineCount: number;
}

export interface IndentLine {
  id: string;
  item: InventoryItemRef;
  quantityRequested: number;
  quantityIssued: number;
  quantityRemaining: number;
}

export interface IndentDetail extends Omit<IndentSummary, "lineCount"> {
  lines: IndentLine[];
}

// ---- Stock adjustments ----

export const ADD_REASONS = ["OPENING_STOCK", "FOUND", "RETURNED", "OTHER"] as const;
export const REMOVE_REASONS = ["DAMAGED", "EXPIRED", "LOST", "USED_NOT_RECORDED", "OTHER"] as const;
export type AdjustmentReason = (typeof ADD_REASONS)[number] | (typeof REMOVE_REASONS)[number] | "COUNT_CORRECTION" | "ITEM_REMOVED";

export const REASON_LABELS: Record<AdjustmentReason, string> = {
  OPENING_STOCK: "Opening stock",
  FOUND: "Found",
  RETURNED: "Returned to store",
  DAMAGED: "Damaged",
  EXPIRED: "Expired",
  LOST: "Lost",
  USED_NOT_RECORDED: "Used, not recorded",
  COUNT_CORRECTION: "Count correction",
  ITEM_REMOVED: "Item removed",
  OTHER: "Other",
};

// ---- Storage ----

export interface StoreBatch {
  id: string;
  item: InventoryItemRef & { category: InventoryCategory };
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number;
  unitCostMinor: number;
  valueMinor: number;
  location: Ref | null;
  receivedAt: string;
}

export interface StorageLocation {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  version: number;
  batches: number;
  units: number;
  valueMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface StockOverview {
  totals: { items: number; units: number; valueMinor: number };
  byCategory: { category: InventoryCategory; items: number; units: number; valueMinor: number }[];
  outOfStock: number;
  needToOrder: number;
  expired: number;
  expiringSoon: number;
  reorder: {
    item: InventoryItemRef;
    reorderLevel: number;
    suggestedQuantity: number;
    preferredSupplier: Ref | null;
    lastUnitCostMinor: number | null;
    estimatedCostMinor: number | null;
  }[];
  expiring: {
    id: string;
    item: InventoryItemRef;
    batchNumber: string | null;
    expiryDate: string | null;
    quantity: number;
    valueMinor: number;
    location: Ref | null;
  }[];
}

export interface BatchesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  locationId?: string;
  category?: InventoryCategory;
  expiry?: "expired" | "soon" | "ok";
}

export interface LocationsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  isActive?: boolean;
}

export interface ItemsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  category?: InventoryCategory;
  isActive?: boolean;
  lowStock?: boolean;
  locationId?: string;
}

export interface SuppliersQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  isActive?: boolean;
}

export interface PurchasesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  supplierId?: string;
}

export interface IndentsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: IndentStatus;
  departmentId?: string;
}
