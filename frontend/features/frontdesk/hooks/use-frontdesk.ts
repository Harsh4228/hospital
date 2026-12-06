"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { frontdeskApi, type PassBody } from "../api/frontdesk-api";
import type { PassesQuery, VisitorPass } from "../types";

// The desk screen stays open all day: counts refresh every minute while it is in front.
const LIVE = CACHE.live(POLL.desk);

export const frontdeskKeys = {
  all: ["frontdesk"] as const,
  summary: ["frontdesk", "summary"] as const,
  beds: ["frontdesk", "beds"] as const,
  doctors: ["frontdesk", "doctors"] as const,
  location: (patientId: string) => ["frontdesk", "location", patientId] as const,
  passes: ["frontdesk", "passes"] as const,
  passList: (query: PassesQuery) => ["frontdesk", "passes", "list", query] as const,
  pass: (id: string) => ["frontdesk", "passes", id] as const,
};

export function useFrontdeskSummary() {
  return useQuery({ queryKey: frontdeskKeys.summary, queryFn: frontdeskApi.summary, ...LIVE });
}

export function useBedAvailability() {
  return useQuery({ queryKey: frontdeskKeys.beds, queryFn: frontdeskApi.beds, ...LIVE });
}

export function useDoctorsToday() {
  return useQuery({ queryKey: frontdeskKeys.doctors, queryFn: frontdeskApi.doctors, ...LIVE });
}

// Not polled: every lookup is written to the audit log as a read of the patient's record.
export function usePatientLocation(patientId: string) {
  return useQuery({ queryKey: frontdeskKeys.location(patientId), queryFn: () => frontdeskApi.patientLocation(patientId), enabled: patientId !== "", staleTime: 60_000 });
}

export function usePasses(query: PassesQuery) {
  return useQuery({ queryKey: frontdeskKeys.passList(query), queryFn: () => frontdeskApi.listPasses(query), placeholderData: keepPreviousData, ...LIVE });
}

export function usePass(id: string) {
  return useQuery({ queryKey: frontdeskKeys.pass(id), queryFn: () => frontdeskApi.getPass(id), enabled: id !== "" });
}

function useRefreshPasses() {
  const queryClient = useQueryClient();
  return (pass: VisitorPass) => {
    queryClient.setQueryData(frontdeskKeys.pass(pass.id), pass);
    queryClient.invalidateQueries({ queryKey: frontdeskKeys.passes });
    queryClient.invalidateQueries({ queryKey: frontdeskKeys.summary });
  };
}

export function useIssuePass() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshPasses();
  return useMutation({
    mutationFn: (body: PassBody) => frontdeskApi.issuePass(body, idem.keyFor(body)),
    onSuccess: (pass) => {
      idem.reset();
      refresh(pass);
    },
  });
}

export type PassAction = { action: "check-in" | "check-out"; pass: VisitorPass } | { action: "cancel"; pass: VisitorPass; reason: string };

export function usePassAction() {
  const refresh = useRefreshPasses();
  return useMutation({
    mutationFn: (vars: PassAction) =>
      vars.action === "check-in"
        ? frontdeskApi.checkIn(vars.pass.id, vars.pass.version)
        : vars.action === "check-out"
          ? frontdeskApi.checkOut(vars.pass.id, vars.pass.version)
          : frontdeskApi.cancel(vars.pass.id, vars.pass.version, (vars as Extract<PassAction, { action: "cancel" }>).reason),
    onSuccess: refresh,
  });
}
