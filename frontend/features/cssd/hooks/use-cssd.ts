"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { cssdApi, type CycleBody, type ResultsBody, type SetBody } from "../api/cssd-api";
import type { CssdCycle, CssdSet, CyclesQuery, SetsQuery } from "../types";

// CSSD keeps the sets board open all shift.
const LIVE = CACHE.live(POLL.board);

export const cssdKeys = {
  all: ["cssd"] as const,
  sets: ["cssd", "sets"] as const,
  setList: (query: SetsQuery) => ["cssd", "sets", "list", query] as const,
  set: (id: string) => ["cssd", "sets", id] as const,
  cycles: ["cssd", "cycles"] as const,
  cycleList: (query: CyclesQuery) => ["cssd", "cycles", "list", query] as const,
  cycle: (id: string) => ["cssd", "cycles", id] as const,
};

export function useSets(query: SetsQuery, enabled = true) {
  return useQuery({ queryKey: cssdKeys.setList(query), queryFn: () => cssdApi.listSets(query), placeholderData: keepPreviousData, enabled, ...LIVE });
}

export function useSet(id: string) {
  return useQuery({ queryKey: cssdKeys.set(id), queryFn: () => cssdApi.getSet(id) });
}

export function useCycles(query: CyclesQuery) {
  return useQuery({ queryKey: cssdKeys.cycleList(query), queryFn: () => cssdApi.listCycles(query), placeholderData: keepPreviousData, ...LIVE });
}

export function useCycle(id: string) {
  return useQuery({ queryKey: cssdKeys.cycle(id), queryFn: () => cssdApi.getCycle(id), ...CACHE.record });
}

// A set or cycle change moves sets, so both lists refresh.
function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: cssdKeys.all });
}

export function useSaveSet() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (vars: { id?: string; version?: number; body: SetBody }) =>
      vars.id ? cssdApi.updateSet(vars.id, { ...vars.body, version: vars.version! }) : cssdApi.createSet(vars.body, idem.keyFor(vars.body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [cssdKeys.sets] },
  });
}

export function useIssueSet() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ set, departmentId, note }: { set: CssdSet; departmentId: string; note: string | null }) => {
      const body = { version: set.version, departmentId, note };
      return cssdApi.issueSet(set.id, body, idem.keyFor({ id: set.id, ...body }));
    },
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [cssdKeys.sets] },
  });
}

export function useReturnSet() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ set, note }: { set: CssdSet; note: string | null }) => {
      const body = { version: set.version, note };
      return cssdApi.returnSet(set.id, body, idem.keyFor({ id: set.id, ...body }));
    },
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [cssdKeys.sets] },
  });
}

export function useStartCycle() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CycleBody) => cssdApi.createCycle(body, idem.keyFor(body)),
    onSuccess: (c: CssdCycle) => {
      idem.reset();
      queryClient.setQueryData(cssdKeys.cycle(c.id), c);
      refresh();
    },
  });
}

export function useRecordResults(id: string) {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: ResultsBody) => cssdApi.recordResults(id, body, idem.keyFor(body)),
    onSuccess: (c: CssdCycle) => {
      idem.reset();
      queryClient.setQueryData(cssdKeys.cycle(c.id), c);
      refresh();
    },
    meta: { invalidates: [cssdKeys.cycle(id)] },
  });
}
