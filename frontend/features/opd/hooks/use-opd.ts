"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { opdApi } from "../api/opd-api";
import type { UpdateOpdVisitBody } from "../schemas/opd-schemas";
import type { OpdVisitsQuery } from "../types";

export const opdKeys = {
  all: ["opd"] as const,
  lists: ["opd", "list"] as const,
  list: (query: OpdVisitsQuery) => ["opd", "list", query] as const,
  details: ["opd", "detail"] as const,
  detail: (id: string) => ["opd", "detail", id] as const,
};

export function useOpdVisits(query: OpdVisitsQuery, { enabled = true } = {}) {
  return useQuery({
    queryKey: opdKeys.list(query),
    queryFn: () => opdApi.list(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useOpdVisit(id: string) {
  return useQuery({
    queryKey: opdKeys.detail(id),
    queryFn: () => opdApi.get(id),
    enabled: Boolean(id),
  });
}

export function useStartVisit() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (appointmentId: string) => opdApi.start(appointmentId, idem.keyFor({ appointmentId })),
    onSuccess: (visit) => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: opdKeys.all });
      queryClient.setQueryData(opdKeys.detail(visit.id), visit);
    },
  });
}

export function useSaveVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateOpdVisitBody }) => opdApi.save(id, body),
    onSuccess: (visit) => {
      queryClient.setQueryData(opdKeys.detail(visit.id), visit);
      queryClient.invalidateQueries({ queryKey: opdKeys.lists });
    },
  });
}

export function useCompleteVisit() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      opdApi.complete(id, version, idem.keyFor({ id, version, action: "complete" })),
    onSuccess: (visit) => {
      idem.reset();
      queryClient.setQueryData(opdKeys.detail(visit.id), visit);
      queryClient.invalidateQueries({ queryKey: opdKeys.all });
      // Completing an OPD visit also marks the appointment completed
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
}

export function useMakeVisitBill() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      opdApi.makeBill(id, version, idem.keyFor({ id, version, action: "bill" })),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: opdKeys.all });
      queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
  });
}

