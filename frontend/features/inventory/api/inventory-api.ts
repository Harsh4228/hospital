import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { IndentBody, ItemBody, PurchaseBody, SupplierBody } from "../schemas/inventory-schemas";
import type {
  IndentDetail,
  IndentSummary,
  IndentsQuery,
  InventoryItem,
  InventoryItemDetail,
  ItemsQuery,
  PurchaseDetail,
  PurchaseSummary,
  PurchasesQuery,
  Supplier,
  SuppliersQuery,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const inventoryApi = {
  listItems: (query: ItemsQuery) => apiRequest<Page<InventoryItem>>("/inventory/items", { query: { ...query } }),
  getItem: (id: string) => apiRequest<{ data: InventoryItemDetail }>(`/inventory/items/${id}`).then(unwrap),
  createItem: (body: ItemBody, idempotencyKey?: string) =>
    apiRequest<{ data: InventoryItem }>("/inventory/items", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateItem: (id: string, body: Partial<ItemBody> & { isActive?: boolean; version: number }) =>
    apiRequest<{ data: InventoryItem }>(`/inventory/items/${id}`, { method: "PATCH", body }).then(unwrap),

  listSuppliers: (query: SuppliersQuery) => apiRequest<Page<Supplier>>("/inventory/suppliers", { query: { ...query } }),
  createSupplier: (body: SupplierBody, idempotencyKey?: string) =>
    apiRequest<{ data: Supplier }>("/inventory/suppliers", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateSupplier: (id: string, body: Partial<SupplierBody> & { isActive?: boolean; version: number }) =>
    apiRequest<{ data: Supplier }>(`/inventory/suppliers/${id}`, { method: "PATCH", body }).then(unwrap),

  listPurchases: (query: PurchasesQuery) => apiRequest<Page<PurchaseSummary>>("/inventory/purchases", { query: { ...query } }),
  getPurchase: (id: string) => apiRequest<{ data: PurchaseDetail }>(`/inventory/purchases/${id}`).then(unwrap),
  createPurchase: (body: PurchaseBody, idempotencyKey?: string) =>
    apiRequest<{ data: PurchaseDetail }>("/inventory/purchases", { method: "POST", body, idempotencyKey }).then(unwrap),

  listIndents: (query: IndentsQuery) => apiRequest<Page<IndentSummary>>("/inventory/indents", { query: { ...query } }),
  getIndent: (id: string) => apiRequest<{ data: IndentDetail }>(`/inventory/indents/${id}`).then(unwrap),
  createIndent: (body: IndentBody, idempotencyKey?: string) =>
    apiRequest<{ data: IndentDetail }>("/inventory/indents", { method: "POST", body, idempotencyKey }).then(unwrap),
  issueIndent: (id: string, body: { version: number; lines: { lineId: string; quantity: number }[] }, idempotencyKey?: string) =>
    apiRequest<{ data: IndentDetail }>(`/inventory/indents/${id}/issue`, { method: "POST", body, idempotencyKey }).then(unwrap),
  cancelIndent: (id: string, version: number, idempotencyKey?: string) =>
    apiRequest<{ data: IndentDetail }>(`/inventory/indents/${id}/cancel`, { method: "POST", body: { version }, idempotencyKey }).then(unwrap),
};
