"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { radiologyApi, type CreateRadiologyOrderBody } from "../api/radiology-api";
import type { RadiologyOrder, RadiologyOrdersQuery } from "../types";

export const radiologyKeys = {
  all: ["radiology"] as const,
  orders: ["radiology", "orders"] as const,
  list: (query: RadiologyOrdersQuery) => ["radiology", "orders", "list", query] as const,
  order: (id: string) => ["radiology", "orders", id] as const,
};

// The worklist stays open in the reporting room: refreshed every 30 s while in front.
export function useRadiologyOrders(query: RadiologyOrdersQuery) {
  return useQuery({ queryKey: radiologyKeys.list(query), queryFn: () => radiologyApi.listOrders(query), placeholderData: keepPreviousData, ...CACHE.live() });
}

export function useRadiologyOrder(id: string) {
  return useQuery({ queryKey: radiologyKeys.order(id), queryFn: () => radiologyApi.getOrder(id), enabled: id !== "", ...CACHE.record });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return (order: RadiologyOrder) => {
    queryClient.setQueryData(radiologyKeys.order(order.id), order);
    queryClient.invalidateQueries({ queryKey: radiologyKeys.orders, refetchType: "inactive" });
  };
}

const meta = { invalidates: [radiologyKeys.orders] };

export function useCreateRadiologyOrder() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreateRadiologyOrderBody) => radiologyApi.createOrder(body, idem.keyFor(body)),
    onSuccess: (order) => {
      idem.reset();
      refresh(order);
    },
    meta,
  });
}

// One hook for every step on an order; each sends the version the screen loaded.
export type RadiologyAction =
  | { action: "schedule"; scheduledAt: string; room: string | null }
  | { action: "perform"; note: string | null }
  | { action: "cancel"; reason: string }
  | { action: "report"; findings: string; impression: string }
  | { action: "verify" }
  | { action: "addendum"; text: string; reason: string | null };

export function useRadiologyAction(order: Pick<RadiologyOrder, "id" | "version">) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (vars: RadiologyAction) => {
      const version = order.version;
      switch (vars.action) {
        case "schedule":
          return radiologyApi.schedule(order.id, { version, scheduledAt: vars.scheduledAt, room: vars.room });
        case "perform":
          return radiologyApi.perform(order.id, { version, note: vars.note });
        case "cancel":
          return radiologyApi.cancel(order.id, { version, reason: vars.reason });
        case "report":
          return radiologyApi.saveReport(order.id, { version, findings: vars.findings, impression: vars.impression });
        case "verify":
          return radiologyApi.verify(order.id, { version });
        case "addendum":
          return radiologyApi.addAddendum(order.id, { version, text: vars.text, reason: vars.reason });
      }
    },
    onSuccess: refresh,
    meta: { invalidates: [radiologyKeys.order(order.id), radiologyKeys.orders] },
  });
}
