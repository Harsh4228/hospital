"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { housekeepingApi, type CreateRequestBody, type DoneBody } from "../api/housekeeping-api";
import type { CleaningType, HousekeepingRequest, RequestsQuery } from "../types";

export const housekeepingKeys = {
  all: ["housekeeping"] as const,
  board: ["housekeeping", "board"] as const,
  requests: ["housekeeping", "requests"] as const,
  requestList: (query: RequestsQuery) => ["housekeeping", "requests", "list", query] as const,
  checklists: ["housekeeping", "checklists"] as const,
};

export function useHousekeepingBoard() {
  return useQuery({ queryKey: housekeepingKeys.board, queryFn: housekeepingApi.board, ...CACHE.live(POLL.board) });
}

export function useCleaningRequests(query: RequestsQuery) {
  return useQuery({ queryKey: housekeepingKeys.requestList(query), queryFn: () => housekeepingApi.listRequests(query), placeholderData: keepPreviousData });
}

export function useChecklists() {
  return useQuery({ queryKey: housekeepingKeys.checklists, queryFn: housekeepingApi.listChecklists });
}

// Every request change refreshes the board and lists; verify also changes the bed board.
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: housekeepingKeys.all });
    queryClient.invalidateQueries({ queryKey: ["beds"] });
  };
}

export function useCreateCleaningRequest() {
  const idem = useIdempotencyKey();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreateRequestBody) => housekeepingApi.createRequest(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

type Move = { kind: "assign"; staffId: string } | { kind: "start" } | { kind: "verify" } | { kind: "cancel"; reason: string } | { kind: "done"; checked: string[]; note: string | null };

export function useMoveCleaningRequest() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ request: r, move }: { request: HousekeepingRequest; move: Move }) => {
      switch (move.kind) {
        case "assign":
          return housekeepingApi.assign(r.id, r.version, move.staffId);
        case "start":
          return housekeepingApi.start(r.id, r.version);
        case "verify":
          return housekeepingApi.verify(r.id, r.version);
        case "cancel":
          return housekeepingApi.cancel(r.id, r.version, move.reason);
        case "done": {
          const body: DoneBody = { version: r.version, checked: move.checked, note: move.note };
          return housekeepingApi.done(r.id, body);
        }
      }
    },
    onSuccess: refresh,
  });
}

export function useSetChecklist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { type: CleaningType; items: string[]; version: number | null }) => housekeepingApi.setChecklist(vars.type, vars.items, vars.version),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: housekeepingKeys.checklists }),
  });
}
