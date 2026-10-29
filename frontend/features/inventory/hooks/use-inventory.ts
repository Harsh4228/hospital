"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { inventoryApi } from "../api/inventory-api";
import type { AdjustBody, IndentBody, ItemBody, LocationBody, PurchaseBody, SupplierBody } from "../schemas/inventory-schemas";
import type { BatchesQuery, IndentsQuery, ItemsQuery, LocationsQuery, PurchasesQuery, SuppliersQuery } from "../types";

export const inventoryKeys = {
  all: ["inventory"] as const,
  items: ["inventory", "items"] as const,
  itemList: (query: ItemsQuery) => ["inventory", "items", "list", query] as const,
  item: (id: string) => ["inventory", "items", id] as const,
  suppliers: ["inventory", "suppliers"] as const,
  supplierList: (query: SuppliersQuery) => ["inventory", "suppliers", query] as const,
  purchases: ["inventory", "purchases"] as const,
  purchaseList: (query: PurchasesQuery) => ["inventory", "purchases", "list", query] as const,
  purchase: (id: string) => ["inventory", "purchases", id] as const,
  indents: ["inventory", "indents"] as const,
  indentList: (query: IndentsQuery) => ["inventory", "indents", "list", query] as const,
  indent: (id: string) => ["inventory", "indents", id] as const,
  overview: ["inventory", "overview"] as const,
  batches: ["inventory", "batches"] as const,
  batchList: (query: BatchesQuery) => ["inventory", "batches", query] as const,
  locations: ["inventory", "locations"] as const,
  locationList: (query: LocationsQuery) => ["inventory", "locations", query] as const,
};

// Anything that moves stock changes the overview, the batch list and the locations too.
function invalidateStock(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [inventoryKeys.items, inventoryKeys.overview, inventoryKeys.batches, inventoryKeys.locations]) {
    queryClient.invalidateQueries({ queryKey: key });
  }
}

// ---- Items ----

export function useItems(query: ItemsQuery) {
  return useQuery({ queryKey: inventoryKeys.itemList(query), queryFn: () => inventoryApi.listItems(query), placeholderData: keepPreviousData });
}

// Items to pick on a purchase or indent: the active ones, A to Z.
// shortcut: the first 100 only (the API's page limit); switch to a search-as-you-type picker
// when a store holds more than 100 active items.
export function useItemChoices() {
  return useItems({ page: 1, pageSize: 100, isActive: true, sort: "name" });
}

export function useItem(id: string) {
  return useQuery({ queryKey: inventoryKeys.item(id), queryFn: () => inventoryApi.getItem(id) });
}

export function useSaveItem() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    // An edit passes the version it started from; a create has none.
    mutationFn: ({ id, body, version }: { id?: string; body: Partial<ItemBody> & { isActive?: boolean }; version?: number }) =>
      id ? inventoryApi.updateItem(id, { ...body, version: version! }) : inventoryApi.createItem(body as ItemBody, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: inventoryKeys.items });
    },
  });
}

// ---- Stock adjustments ----

export function useAdjustStock(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: AdjustBody) => inventoryApi.adjustStock(id, body, idem.keyFor(body)),
    onSuccess: (item) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.item(id), item);
      invalidateStock(queryClient);
    },
  });
}

export function useWriteOffExpired(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (note: string | null) => inventoryApi.writeOffExpired(id, note, idem.keyFor({ note })),
    onSuccess: (item) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.item(id), item);
      invalidateStock(queryClient);
    },
  });
}

export function useRemoveItem(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: { version: number; note: string | null }) => inventoryApi.removeItem(id, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.removeQueries({ queryKey: inventoryKeys.item(id) });
      invalidateStock(queryClient);
    },
  });
}

// ---- Storage ----

export function useStockOverview() {
  return useQuery({ queryKey: inventoryKeys.overview, queryFn: inventoryApi.getOverview });
}

export function useBatches(query: BatchesQuery) {
  return useQuery({ queryKey: inventoryKeys.batchList(query), queryFn: () => inventoryApi.listBatches(query), placeholderData: keepPreviousData });
}

export function useLocations(query: LocationsQuery) {
  return useQuery({ queryKey: inventoryKeys.locationList(query), queryFn: () => inventoryApi.listLocations(query), placeholderData: keepPreviousData });
}

export function useLocationChoices() {
  return useLocations({ page: 1, pageSize: 100, isActive: true, sort: "name" });
}

export function useSaveLocation() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: Partial<LocationBody> & { isActive?: boolean }; version?: number }) =>
      id ? inventoryApi.updateLocation(id, { ...body, version: version! }) : inventoryApi.createLocation(body as LocationBody, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: inventoryKeys.locations });
    },
  });
}

// ---- Suppliers ----

export function useSuppliers(query: SuppliersQuery) {
  return useQuery({ queryKey: inventoryKeys.supplierList(query), queryFn: () => inventoryApi.listSuppliers(query), placeholderData: keepPreviousData });
}

export function useSupplierChoices() {
  return useSuppliers({ page: 1, pageSize: 100, isActive: true, sort: "name" });
}

export function useSaveSupplier() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, body, version }: { id?: string; body: Partial<SupplierBody> & { isActive?: boolean }; version?: number }) =>
      id ? inventoryApi.updateSupplier(id, { ...body, version: version! }) : inventoryApi.createSupplier(body as SupplierBody, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: inventoryKeys.suppliers });
    },
  });
}

// ---- Goods received ----

export function usePurchases(query: PurchasesQuery) {
  return useQuery({ queryKey: inventoryKeys.purchaseList(query), queryFn: () => inventoryApi.listPurchases(query), placeholderData: keepPreviousData });
}

export function usePurchase(id: string) {
  return useQuery({ queryKey: inventoryKeys.purchase(id), queryFn: () => inventoryApi.getPurchase(id) });
}

export function useReceiveGoods() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: PurchaseBody) => inventoryApi.createPurchase(body, idem.keyFor(body)),
    onSuccess: (purchase) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.purchase(purchase.id), purchase);
      // Stock changed on every item received.
      queryClient.invalidateQueries({ queryKey: inventoryKeys.purchases });
      invalidateStock(queryClient);
    },
  });
}

// ---- Indents ----

export function useIndents(query: IndentsQuery) {
  return useQuery({ queryKey: inventoryKeys.indentList(query), queryFn: () => inventoryApi.listIndents(query), placeholderData: keepPreviousData });
}

export function useIndent(id: string) {
  return useQuery({ queryKey: inventoryKeys.indent(id), queryFn: () => inventoryApi.getIndent(id) });
}

export function useRaiseIndent() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: IndentBody) => inventoryApi.createIndent(body, idem.keyFor(body)),
    onSuccess: (indent) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.indent(indent.id), indent);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.indents });
    },
  });
}

export function useIssueIndent(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: { version: number; lines: { lineId: string; quantity: number }[] }) => inventoryApi.issueIndent(id, body, idem.keyFor(body)),
    onSuccess: (indent) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.indent(id), indent);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.indents });
      invalidateStock(queryClient);
    },
  });
}

export function useCancelIndent(id: string) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (version: number) => inventoryApi.cancelIndent(id, version, idem.keyFor({ version })),
    onSuccess: (indent) => {
      idem.reset();
      queryClient.setQueryData(inventoryKeys.indent(id), indent);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.indents });
    },
  });
}
