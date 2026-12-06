"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { dietApi, type DietOrderBody, type DietTypeBody } from "../api/diet-api";
import type { DietMeal, DietType, DietTypesQuery } from "../types";

export const dietKeys = {
  all: ["diet"] as const,
  types: ["diet", "types"] as const,
  typeList: (query: DietTypesQuery) => ["diet", "types", "list", query] as const,
  admission: (id: string) => ["diet", "admission", id] as const,
  kitchen: ["diet", "kitchen"] as const,
  kitchenDay: (date: string) => ["diet", "kitchen", date] as const,
};

export function useDietTypes(query: DietTypesQuery) {
  return useQuery({ queryKey: dietKeys.typeList(query), queryFn: () => dietApi.listTypes(query), placeholderData: keepPreviousData });
}

export function useSaveDietType(existing: DietType | null) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DietTypeBody & { isActive: boolean }) => {
      if (existing) return dietApi.updateType(existing.id, { ...body, version: existing.version });
      const create = { name: body.name, description: body.description, dailyChargeMinor: body.dailyChargeMinor, serviceId: body.serviceId };
      return dietApi.createType(create, idem.keyFor(create));
    },
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: dietKeys.types });
    },
  });
}

export function useAdmissionDiet(admissionId: string) {
  return useQuery({ queryKey: dietKeys.admission(admissionId), queryFn: () => dietApi.admissionDiet(admissionId), enabled: admissionId !== "", ...CACHE.record });
}

function useRefreshAdmission(admissionId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: dietKeys.admission(admissionId) });
    queryClient.invalidateQueries({ queryKey: dietKeys.kitchen });
  };
}

export function useCreateDietOrder(admissionId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefreshAdmission(admissionId);
  return useMutation({
    mutationFn: (body: DietOrderBody) => dietApi.createOrder(admissionId, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useStopDietOrder(admissionId: string) {
  const refresh = useRefreshAdmission(admissionId);
  return useMutation({
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string }) => dietApi.stopOrder(id, version, reason),
    onSuccess: refresh,
  });
}

// The kitchen keeps the meal list open through the day.
export function useKitchen(date: string) {
  return useQuery({ queryKey: dietKeys.kitchenDay(date), queryFn: () => dietApi.kitchen(date), placeholderData: keepPreviousData, ...CACHE.live(POLL.board) });
}

export function useMarkServed() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { orderId: string; meal: DietMeal; date: string }) => dietApi.markServed(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: dietKeys.kitchen });
    },
  });
}
