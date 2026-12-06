"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { emergencyApi } from "../api/emergency-api";
import type { AdmitBody, CompleteDetailsBody, NewCaseBody, NoteBody, NoteErrorBody, StatusBody, TriageBody } from "../schemas/emergency-schemas";
import type { IntimationBody, MlcBody } from "../schemas/mlc-schemas";
import type { CasesQuery, EmergencyCaseDetail, MlcRegisterQuery, NurseTasksQuery } from "../types";

export const emergencyKeys = {
  all: ["emergency"] as const,
  cases: ["emergency", "cases"] as const,
  caseList: (query: CasesQuery) => ["emergency", "cases", "list", query] as const,
  case: (id: string) => ["emergency", "cases", id] as const,
  nurseTasks: (query: NurseTasksQuery) => ["nursing", "tasks", query] as const,
  mlcs: ["emergency", "mlc"] as const,
  mlcList: (query: MlcRegisterQuery) => ["emergency", "mlc", "list", query] as const,
  mlc: (caseId: string) => ["emergency", "mlc", "case", caseId] as const,
};

// The board is live: waits and overdue flags change by the minute.

export function useEmergencyCases(query: CasesQuery) {
  return useQuery({
    queryKey: emergencyKeys.caseList(query),
    queryFn: () => emergencyApi.listCases(query),
    placeholderData: keepPreviousData,
    ...CACHE.live(POLL.board),
  });
}

export function useEmergencyCase(id: string) {
  return useQuery({ queryKey: emergencyKeys.case(id), queryFn: () => emergencyApi.getCase(id) });
}

export function useNurseTasks(query: NurseTasksQuery) {
  return useQuery({
    queryKey: emergencyKeys.nurseTasks(query),
    queryFn: () => emergencyApi.nurseTasks(query),
    placeholderData: keepPreviousData,
    ...CACHE.live(POLL.board),
  });
}

export function useCreateCase() {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (body: NewCaseBody) => emergencyApi.createCase(body, idem.keyFor(body)),
    onSuccess: (c) => {
      idem.reset();
      queryClient.setQueryData(emergencyKeys.case(c.id), c);
      queryClient.invalidateQueries({ queryKey: emergencyKeys.cases });
    },
  });
}

// Every change to a case returns the whole case; store it and refresh the board.
function useCaseMutation<V>(send: (vars: V, idempotencyKey: string) => Promise<EmergencyCaseDetail>, alsoChanges: string[] = []) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => send(vars, idem.keyFor(vars)),
    onSuccess: (c) => {
      idem.reset();
      queryClient.setQueryData(emergencyKeys.case(c.id), c);
      queryClient.invalidateQueries({ queryKey: emergencyKeys.cases });
      for (const root of alsoChanges) queryClient.invalidateQueries({ queryKey: [root] });
    },
  });
}

export function useUpdateTriage(caseId: string) {
  return useCaseMutation((body: TriageBody) => emergencyApi.updateTriage(caseId, body));
}

export function useCompleteDetails(caseId: string) {
  return useCaseMutation((body: CompleteDetailsBody, key) => emergencyApi.completeDetails(caseId, body, key));
}

export function useUpdateStatus(caseId: string) {
  return useCaseMutation((body: StatusBody) => emergencyApi.updateStatus(caseId, body));
}

export function useAdmitCase(caseId: string) {
  // A new admission takes a bed and shows on the IPD and bed lists.
  return useCaseMutation((body: AdmitBody, key) => emergencyApi.admit(caseId, body, key), ["ipd", "beds"]);
}

// Notes return the note only, so the case is fetched again.
function useNoteMutation<V>(caseId: string, send: (vars: V, idempotencyKey: string) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => send(vars, idem.keyFor(vars)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: emergencyKeys.case(caseId) });
    },
  });
}

export function useAddNote(caseId: string) {
  return useNoteMutation(caseId, (body: NoteBody, key) => emergencyApi.addNote(caseId, body, key));
}

export function useMarkNoteInError(caseId: string) {
  return useNoteMutation(caseId, ({ noteId, ...body }: NoteErrorBody & { noteId: string }, key) => emergencyApi.markNoteInError(caseId, noteId, body, key));
}

// ---- Medico-legal cases -------------------------------------------------------------------

export function useMlcRegister(query: MlcRegisterQuery) {
  return useQuery({ queryKey: emergencyKeys.mlcList(query), queryFn: () => emergencyApi.mlcRegister(query), placeholderData: keepPreviousData });
}

export function useCaseMlc(caseId: string, enabled = true) {
  return useQuery({ queryKey: emergencyKeys.mlc(caseId), queryFn: () => emergencyApi.getMlc(caseId), enabled });
}

// Any MLC change refreshes the case's MLC, the case (its chip), the board and the register.
function useMlcMutation<V>(caseId: string, send: (vars: V, idempotencyKey: string) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const idem = useIdempotencyKey();
  return useMutation({
    mutationFn: (vars: V) => send(vars, idem.keyFor(vars)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: emergencyKeys.mlc(caseId) });
      queryClient.invalidateQueries({ queryKey: emergencyKeys.mlcs });
      queryClient.invalidateQueries({ queryKey: emergencyKeys.cases });
    },
    meta: { invalidates: [emergencyKeys.mlc(caseId)] },
  });
}

export function useMarkMlc(caseId: string) {
  return useMlcMutation(caseId, (body: MlcBody, key) => emergencyApi.markMlc(caseId, body, key));
}

export function useUpdateMlc(caseId: string) {
  return useMlcMutation(caseId, (body: Omit<MlcBody, "type" | "reason"> & { version: number }) => emergencyApi.updateMlc(caseId, body));
}

export function useMarkMlcError(caseId: string) {
  return useMlcMutation(caseId, (body: { version: number; reason: string }) => emergencyApi.markMlcError(caseId, body));
}

export function useAddIntimation(caseId: string) {
  return useMlcMutation(caseId, (body: IntimationBody, key) => emergencyApi.addIntimation(caseId, body, key));
}

export function useSetIntimationReference(caseId: string) {
  return useMlcMutation(caseId, ({ intimationId, ...body }: { intimationId: string; version: number; referenceNumber: string }) =>
    emergencyApi.setIntimationReference(caseId, intimationId, body),
  );
}
