"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { nursingApi, type HandoverBody, type IoEntryBody } from "../api/nursing-api";
import type { IoEntry, NursingHandover } from "../types";

export const nursingKeys = {
  all: ["nursing"] as const,
  handovers: ["nursing", "handovers"] as const,
  ward: (wardId: string) => ["nursing", "handovers", "ward", wardId] as const,
  receivers: ["nursing", "receivers"] as const,
  mine: ["nursing", "handovers", "mine"] as const,
  admissionHandovers: (admissionId: string, page: number) => ["nursing", "handovers", "admission", admissionId, page] as const,
  ioCharts: (admissionId: string) => ["nursing", "io", admissionId] as const,
  ioChart: (admissionId: string, date: string) => ["nursing", "io", admissionId, date] as const,
};

// The ward list stays open at the nurses' station: it refreshes like a board.
export function useWardHandovers(wardId: string) {
  return useQuery({ queryKey: nursingKeys.ward(wardId), queryFn: () => nursingApi.wardHandovers(wardId || undefined), placeholderData: keepPreviousData, ...CACHE.live(POLL.desk) });
}

export function useHandoverReceivers(enabled = true) {
  return useQuery({ queryKey: nursingKeys.receivers, queryFn: nursingApi.receivers, enabled, ...CACHE.master });
}

export function usePendingHandovers(enabled = true) {
  return useQuery({ queryKey: nursingKeys.mine, queryFn: nursingApi.pendingForMe, enabled, ...CACHE.live(POLL.desk) });
}

// Not polled: each read is audited against the patient.
export function useAdmissionHandovers(admissionId: string, page: number) {
  return useQuery({
    queryKey: nursingKeys.admissionHandovers(admissionId, page),
    queryFn: () => nursingApi.listHandovers(admissionId, { page, pageSize: 10 }),
    placeholderData: keepPreviousData,
    ...CACHE.record,
  });
}

function useRefreshHandovers() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: nursingKeys.handovers });
}

export function useCreateHandover(admissionId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefreshHandovers();
  return useMutation({
    mutationFn: (body: HandoverBody) => nursingApi.createHandover(admissionId, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [nursingKeys.handovers] },
  });
}

export function useUpdateHandover() {
  const refresh = useRefreshHandovers();
  return useMutation({
    mutationFn: ({ handover, body }: { handover: NursingHandover; body: Partial<HandoverBody> }) => nursingApi.updateHandover(handover, body),
    onSuccess: refresh,
    meta: { invalidates: [nursingKeys.handovers] },
  });
}

export function useAcknowledgeHandover() {
  const refresh = useRefreshHandovers();
  return useMutation({
    mutationFn: (handover: NursingHandover) => nursingApi.acknowledge(handover),
    onSuccess: refresh,
    meta: { invalidates: [nursingKeys.handovers] },
  });
}

export function useIoChart(admissionId: string, date: string) {
  return useQuery({
    queryKey: nursingKeys.ioChart(admissionId, date),
    queryFn: () => nursingApi.ioChart(admissionId, date || undefined),
    placeholderData: keepPreviousData,
    ...CACHE.record,
  });
}

export function useAddIoEntry(admissionId: string) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: IoEntryBody) => nursingApi.addIoEntry(admissionId, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: nursingKeys.ioCharts(admissionId) });
    },
    meta: { invalidates: [nursingKeys.ioCharts(admissionId)] },
  });
}

export function useMarkIoError(admissionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entry, reason }: { entry: IoEntry; reason: string }) => nursingApi.markIoError(admissionId, entry, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: nursingKeys.ioCharts(admissionId) }),
    meta: { invalidates: [nursingKeys.ioCharts(admissionId)] },
  });
}
