"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE } from "@/shared/lib/query-policy";
import { emrApi, type ProblemBody } from "../api/emr-api";
import type { EmrProblem, ProblemsQuery } from "../types";

export const emrKeys = {
  all: ["emr"] as const,
  patient: (patientId: string) => ["emr", patientId] as const,
  summary: (patientId: string) => ["emr", patientId, "summary"] as const,
  problems: (patientId: string) => ["emr", patientId, "problems"] as const,
  problemList: (patientId: string, query: ProblemsQuery) => ["emr", patientId, "problems", query] as const,
};

export function useEmrSummary(patientId: string) {
  return useQuery({ queryKey: emrKeys.summary(patientId), queryFn: () => emrApi.summary(patientId), ...CACHE.record });
}

export function useProblems(patientId: string, query: ProblemsQuery) {
  return useQuery({ queryKey: emrKeys.problemList(patientId, query), queryFn: () => emrApi.listProblems(patientId, query), placeholderData: keepPreviousData });
}

// The problem list and the summary's active problems change together.
function useRefresh(patientId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: emrKeys.patient(patientId) });
}

export function useAddProblem(patientId: string) {
  const idem = useIdempotencyKey();
  const refresh = useRefresh(patientId);
  return useMutation({
    mutationFn: (body: ProblemBody) => emrApi.addProblem(patientId, body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
    meta: { invalidates: [emrKeys.patient(patientId)] },
  });
}

export function useUpdateProblem(patientId: string) {
  const refresh = useRefresh(patientId);
  return useMutation({
    mutationFn: (vars: { problem: EmrProblem; body: ProblemBody }) => emrApi.updateProblem(patientId, vars.problem.id, vars.problem.version, vars.body),
    onSuccess: refresh,
    meta: { invalidates: [emrKeys.patient(patientId)] },
  });
}

export function useMarkProblemInError(patientId: string) {
  const refresh = useRefresh(patientId);
  return useMutation({
    mutationFn: (vars: { problem: EmrProblem; reason: string }) => emrApi.markEnteredInError(patientId, vars.problem.id, vars.problem.version, vars.reason),
    onSuccess: refresh,
    meta: { invalidates: [emrKeys.patient(patientId)] },
  });
}
