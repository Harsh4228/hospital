"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { poApi } from "../api/po-api";
import type { PurchaseOrdersQuery, VendorReturnsQuery } from "../po-types";
import type { PurchaseOrderBody, VendorReturnBody } from "../schemas/po-schemas";
import { inventoryKeys } from "./use-inventory";

export const poKeys = {
  orders: ["inventory", "purchase-orders"] as const,
  orderList: (query: PurchaseOrdersQuery) => ["inventory", "purchase-orders", "list", query] as const,
  order: (id: string) => ["inventory", "purchase-orders", id] as const,
  returns: ["inventory", "vendor-returns"] as const,
  returnList: (query: VendorReturnsQuery) => ["inventory", "vendor-returns", "list", query] as const,
};

export function usePurchaseOrders(query: PurchaseOrdersQuery) {
  return useQuery({ queryKey: poKeys.orderList(query), queryFn: () => poApi.listOrders(query), placeholderData: keepPreviousData });
}

export function usePurchaseOrder(id: string | undefined) {
  return useQuery({ queryKey: poKeys.order(id ?? ""), queryFn: () => poApi.getOrder(id!), enabled: !!id });
}

export function useSavePurchaseOrder() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: PurchaseOrderBody; version?: number }) =>
      id ? poApi.updateOrder(id, { ...body, version: version! }) : poApi.createOrder(body, idem.keyFor(body)),
    onSuccess: (order) => {
      idem.reset();
      queryClient.setQueryData(poKeys.order(order.id), order);
      queryClient.invalidateQueries({ queryKey: poKeys.orders });
    },
  });
}

export function usePurchaseOrderAction(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ action, version, reason }: { action: "submit" | "approve" | "reject" | "cancel"; version: number; reason?: string | null }) => {
      const body = action === "submit" || action === "approve" ? { version } : { version, reason: reason ?? null };
      return poApi.act(id, action, body, idem.keyFor({ action, ...body }));
    },
    onSuccess: (order) => {
      idem.reset();
      queryClient.setQueryData(poKeys.order(id), order);
      queryClient.invalidateQueries({ queryKey: poKeys.orders });
    },
  });
}

export function useVendorReturns(query: VendorReturnsQuery) {
  return useQuery({ queryKey: poKeys.returnList(query), queryFn: () => poApi.listReturns(query), placeholderData: keepPreviousData });
}

export function useCreateVendorReturn() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: VendorReturnBody) => poApi.createReturn(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: poKeys.returns });
      // Stock went down.
      for (const key of [inventoryKeys.items, inventoryKeys.overview, inventoryKeys.batches, inventoryKeys.locations]) queryClient.invalidateQueries({ queryKey: key });
    },
  });
}
