// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { IndentDetail, IndentSummary, InventoryItem, InventoryItemDetail, InventoryItemRef, PurchaseDetail, PurchaseSummary, Supplier } from "./types";

export const contract: [
  SameFields<InventoryItem, ApiSchema<"InventoryItem">>,
  SameFields<InventoryItemDetail, ApiSchema<"InventoryItemDetail">>,
  SameFields<InventoryItemRef, ApiSchema<"InventoryItemRef">>,
  SameFields<Supplier, ApiSchema<"Supplier">>,
  SameFields<PurchaseSummary, ApiSchema<"PurchaseSummary">>,
  SameFields<PurchaseDetail, ApiSchema<"PurchaseDetail">>,
  SameFields<IndentSummary, ApiSchema<"IndentSummary">>,
  SameFields<IndentDetail, ApiSchema<"IndentDetail">>,
] = [true, true, true, true, true, true, true, true];
