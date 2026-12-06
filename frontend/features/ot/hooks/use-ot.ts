"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { otApi, type StatusBody, type SurgeryBody, type TheatreBody } from "../api/ot-api";
import type { OtNotes, OtSurgery } from "../types";

export const otKeys = {
  all: ["ot"] as const,
  theatres: (includeInactive: boolean) => ["ot", "theatres", includeInactive] as const,
  schedules: ["ot", "schedule"] as const,
  schedule: (date: string) => ["ot", "schedule", date] as const,
  surgery: (id: string) => ["ot", "surgery", id] as const,
};

export function useTheatres(includeInactive = false) {
  return useQuery({ queryKey: otKeys.theatres(includeInactive), queryFn: () => otApi.theatres(includeInactive), ...CACHE.master });
}

// The day board in the OT corridor: refreshed like a board.
export function useOtSchedule(date: string) {
  return useQuery({ queryKey: otKeys.schedule(date), queryFn: () => otApi.schedule(date), placeholderData: keepPreviousData, ...CACHE.live(POLL.board) });
}

export function useSurgery(id: string) {
  return useQuery({ queryKey: otKeys.surgery(id), queryFn: () => otApi.get(id) });
}

function useStore() {
  const queryClient = useQueryClient();
  return (s: OtSurgery) => {
    queryClient.setQueryData(otKeys.surgery(s.id), s);
    queryClient.invalidateQueries({ queryKey: otKeys.schedules });
  };
}

export function useBookSurgery() {
  const idem = useIdempotencyKey();
  const store = useStore();
  return useMutation({
    mutationFn: (body: SurgeryBody) => otApi.book(body, idem.keyFor(body)),
    onSuccess: (s) => {
      idem.reset();
      store(s);
    },
  });
}

export function useTickChecklist(id: string) {
  const store = useStore();
  return useMutation({
    mutationFn: ({ surgery, item, done }: { surgery: OtSurgery; item: string; done: boolean }) => otApi.checklist(surgery, item, done),
    onSuccess: store,
    meta: { invalidates: [otKeys.surgery(id)] },
  });
}

export function useSurgeryStatus(id: string) {
  const store = useStore();
  return useMutation({ mutationFn: (body: StatusBody) => otApi.status(id, body), onSuccess: store, meta: { invalidates: [otKeys.surgery(id)] } });
}

export function useSaveNotes(id: string) {
  const store = useStore();
  return useMutation({ mutationFn: (body: OtNotes & { version: number }) => otApi.notes(id, body), onSuccess: store, meta: { invalidates: [otKeys.surgery(id)] } });
}

export function useAddAddendum(id: string) {
  const idem = useIdempotencyKey();
  const store = useStore();
  return useMutation({
    mutationFn: (note: string) => otApi.addendum(id, note, idem.keyFor({ note })),
    onSuccess: (s) => {
      idem.reset();
      store(s);
    },
  });
}

export function useSaveTheatre() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: { id?: string; version?: number; body: TheatreBody }) =>
      vars.id ? otApi.updateTheatre(vars.id, { ...vars.body, version: vars.version! }) : otApi.createTheatre(vars.body, idem.keyFor(vars.body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: ["ot", "theatres"] });
    },
  });
}
