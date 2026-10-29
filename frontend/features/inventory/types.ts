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

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  reorderLevel: number;
  quantityOnHand: number;
  lowStock: boolean;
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
  receivedAt: string;
}

export interface StockMovement {
  id: string;
  type: "RECEIPT" | "ISSUE";
  quantity: number;
  balanceAfter: number;
  referenceId: string;
  referenceNumber: string;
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

export interface ItemsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  category?: InventoryCategory;
  isActive?: boolean;
  lowStock?: boolean;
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
