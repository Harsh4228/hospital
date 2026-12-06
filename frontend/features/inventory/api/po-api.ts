import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { PurchaseOrderDetail, PurchaseOrderSummary, PurchaseOrdersQuery, VendorReturnDetail, VendorReturnSummary, VendorReturnsQuery } from "../po-types";
import type { PurchaseOrderBody, VendorReturnBody } from "../schemas/po-schemas";

const unwrap = <T,>(res: { data: T }) => res.data;
type Order = { data: PurchaseOrderDetail };

export const poApi = {
  listOrders: (query: PurchaseOrdersQuery) => apiRequest<Page<PurchaseOrderSummary>>("/inventory/purchase-orders", { query: { ...query } }),
  getOrder: (id: string) => apiRequest<Order>(`/inventory/purchase-orders/${id}`).then(unwrap),
  createOrder: (body: PurchaseOrderBody, idempotencyKey?: string) =>
    apiRequest<Order>("/inventory/purchase-orders", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateOrder: (id: string, body: PurchaseOrderBody & { version: number }) =>
    apiRequest<Order>(`/inventory/purchase-orders/${id}`, { method: "PATCH", body }).then(unwrap),
  // submit, approve, reject, cancel: each sends the version loaded.
  act: (id: string, action: "submit" | "approve" | "reject" | "cancel", body: { version: number; reason?: string | null }, idempotencyKey?: string) =>
    apiRequest<Order>(`/inventory/purchase-orders/${id}/${action}`, { method: "POST", body, idempotencyKey }).then(unwrap),

  listReturns: (query: VendorReturnsQuery) => apiRequest<Page<VendorReturnSummary>>("/inventory/vendor-returns", { query: { ...query } }),
  getReturn: (id: string) => apiRequest<{ data: VendorReturnDetail }>(`/inventory/vendor-returns/${id}`).then(unwrap),
  createReturn: (body: VendorReturnBody, idempotencyKey?: string) =>
    apiRequest<{ data: VendorReturnDetail }>("/inventory/vendor-returns", { method: "POST", body, idempotencyKey }).then(unwrap),
};
