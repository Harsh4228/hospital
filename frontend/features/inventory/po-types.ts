// Purchase orders and vendor returns, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";
import type { InventoryItemRef } from "./types";

export const PO_STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const PO_STATUS: Record<PoStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SUBMITTED: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  REJECTED: { label: "Rejected", tone: "critical" },
  PARTIALLY_RECEIVED: { label: "Part received", tone: "warning" },
  RECEIVED: { label: "Received", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const RETURN_REASONS = ["DAMAGED", "EXPIRED", "WRONG_ITEM", "QUALITY_ISSUE", "EXCESS", "OTHER"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  DAMAGED: "Damaged",
  EXPIRED: "Expired",
  WRONG_ITEM: "Wrong item",
  QUALITY_ISSUE: "Quality issue",
  EXCESS: "Excess supply",
  OTHER: "Other",
};

type Person = { id: string; name: string | null } | null;

export interface PurchaseOrderSummary {
  id: string;
  poNumber: string;
  supplier: { id: string; name: string };
  status: PoStatus;
  expectedDate: string | null;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  lineCount: number;
  createdBy: Person;
  createdAt: string;
  version: number;
}

export interface PurchaseOrderLine {
  id: string;
  item: InventoryItemRef;
  quantityOrdered: number;
  quantityReceived: number;
  quantityOpen: number;
  unitRateMinor: number;
  taxRateBasisPoints: number;
  lineSubtotalMinor: number;
  lineTaxMinor: number;
  lineTotalMinor: number;
}

export interface PurchaseOrderDetail {
  id: string;
  poNumber: string;
  supplier: { id: string; name: string };
  status: PoStatus;
  expectedDate: string | null;
  notes: string | null;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  createdBy: Person;
  createdAt: string;
  submittedBy: Person;
  submittedAt: string | null;
  approvedBy: Person;
  approvedAt: string | null;
  rejectedBy: Person;
  rejectedAt: string | null;
  rejectionReason: string | null;
  cancelledBy: Person;
  cancelledAt: string | null;
  cancelReason: string | null;
  version: number;
  lines: PurchaseOrderLine[];
  receipts: { id: string; purchaseNumber: string; receivedAt: string; totalMinor: number }[];
}

export interface VendorReturnSummary {
  id: string;
  returnNumber: string;
  supplier: { id: string; name: string };
  reason: ReturnReason;
  note: string | null;
  totalMinor: number;
  returnedAt: string;
  lineCount: number;
}

export interface VendorReturnDetail extends Omit<VendorReturnSummary, "lineCount"> {
  returnedBy: Person;
  lines: {
    id: string;
    item: InventoryItemRef;
    batchId: string;
    batchNumber: string | null;
    expiryDate: string | null;
    quantity: number;
    unitCostMinor: number;
    lineTotalMinor: number;
  }[];
}

export interface PurchaseOrdersQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: PoStatus;
  supplierId?: string;
}

export interface VendorReturnsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  supplierId?: string;
}
