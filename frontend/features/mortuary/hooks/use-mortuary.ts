"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { mortuaryApi, type AdmitBody, type CertificateBody, type ReleaseBody, type UpdateCaseBody } from "../api/mortuary-api";
import type { CasesQuery, MortuaryCase } from "../types";

export const mortuaryKeys = {
  all: ["mortuary"] as const,
  board: ["mortuary", "board"] as const,
  cases: ["mortuary", "cases"] as const,
  caseList: (query: CasesQuery) => ["mortuary", "cases", "list", query] as const,
  case: (id: string) => ["mortuary", "cases", id] as const,
};

export function useMortuaryBoard() {
  return useQuery({ queryKey: mortuaryKeys.board, queryFn: mortuaryApi.board, ...CACHE.live(POLL.desk) });
}

export function useMortuaryCases(query: CasesQuery) {
  return useQuery({ queryKey: mortuaryKeys.caseList(query), queryFn: () => mortuaryApi.listCases(query), placeholderData: keepPreviousData });
}

export function useMortuaryCase(id: string) {
  return useQuery({ queryKey: mortuaryKeys.case(id), queryFn: () => mortuaryApi.getCase(id), enabled: id !== "", ...CACHE.record });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return (c?: MortuaryCase) => {
    if (c) queryClient.setQueryData(mortuaryKeys.case(c.id), c);
    queryClient.invalidateQueries({ queryKey: mortuaryKeys.board });
    queryClient.invalidateQueries({ queryKey: mortuaryKeys.cases });
  };
}

export function useCreateChamber() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { code: string; note: string | null }) => mortuaryApi.createChamber(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useUpdateChamber() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; version: number; code: string; maintenance: boolean; note: string | null }) => mortuaryApi.updateChamber(id, body),
    onSuccess: () => refresh(),
  });
}

export function useAdmitBody() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: AdmitBody) => mortuaryApi.admit(body, idem.keyFor(body)),
    onSuccess: (c) => {
      idem.reset();
      refresh(c);
    },
  });
}

export function useUpdateMortuaryCase() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ c, body }: { c: MortuaryCase; body: UpdateCaseBody }) => mortuaryApi.updateCase(c.id, c.version, body),
    onSuccess: refresh,
  });
}

export function useMoveChamber() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ c, chamberId }: { c: MortuaryCase; chamberId: string }) => mortuaryApi.moveChamber(c.id, c.version, chamberId),
    onSuccess: refresh,
  });
}

export function useSaveCertificate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ c, body }: { c: MortuaryCase; body: CertificateBody }) => mortuaryApi.saveCertificate(c.id, c.version, body),
    onSuccess: refresh,
  });
}

export function useReleaseBody() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ c, body }: { c: MortuaryCase; body: ReleaseBody }) => mortuaryApi.release(c.id, c.version, body),
    onSuccess: refresh,
  });
}
