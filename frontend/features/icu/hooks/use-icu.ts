"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { icuApi, type IcuEntryBody } from "../api/icu-api";
import type { IcuEntry } from "../types";

export const icuKeys = {
  all: ["icu"] as const,
  patients: ["icu", "patients"] as const,
  flowsheets: (admissionId: string) => ["icu", "flowsheet", admissionId] as const,
  flowsheet: (admissionId: string, date: string) => ["icu", "flowsheet", admissionId, date] as const,
};

// The ICU list stays open at the nurses' station: it refreshes like a board.
export function useIcuPatients() {
  return useQuery({ queryKey: icuKeys.patients, queryFn: icuApi.patients, ...CACHE.live(POLL.board) });
}

// Not polled: each read is audited against the patient. Charting refreshes it.
export function useFlowsheet(admissionId: string, date: string) {
  return useQuery({
    queryKey: icuKeys.flowsheet(admissionId, date),
    queryFn: () => icuApi.flowsheet(admissionId, date || undefined),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

function useRefresh(admissionId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: icuKeys.flowsheets(admissionId) });
    queryClient.invalidateQueries({ queryKey: icuKeys.patients });
  };
}

export function useAddIcuEntry(admissionId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefresh(admissionId);
  return useMutation({
    mutationFn: (body: IcuEntryBody) => icuApi.addEntry(admissionId, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [icuKeys.flowsheets(admissionId)] },
  });
}

export function useMarkIcuEntryError(admissionId: string) {
  const refresh = useRefresh(admissionId);
  return useMutation({
    mutationFn: ({ entry, reason }: { entry: IcuEntry; reason: string }) => icuApi.markError(admissionId, entry, reason),
    onSuccess: refresh,
    meta: { invalidates: [icuKeys.flowsheets(admissionId)] },
  });
}
