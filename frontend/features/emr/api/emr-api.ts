import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { EmrProblem, EmrSummary, ProblemStatus, ProblemsQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface ProblemBody {
  title: string;
  icd10Code: string | null;
  onsetDate: string | null;
  status: ProblemStatus;
  resolvedDate: string | null;
  notes: string | null;
}

const base = (patientId: string) => `/emr/patients/${patientId}`;

export const emrApi = {
  summary: (patientId: string) => apiRequest<{ data: EmrSummary }>(`${base(patientId)}/summary`).then(unwrap),
  listProblems: (patientId: string, query: ProblemsQuery) => apiRequest<Page<EmrProblem>>(`${base(patientId)}/problems`, { query: { ...query } }),
  addProblem: (patientId: string, body: ProblemBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmrProblem }>(`${base(patientId)}/problems`, { method: "POST", body, idempotencyKey }).then(unwrap),
  updateProblem: (patientId: string, id: string, version: number, body: ProblemBody) =>
    apiRequest<{ data: EmrProblem }>(`${base(patientId)}/problems/${id}`, { method: "PATCH", body: { ...body, version } }).then(unwrap),
  markEnteredInError: (patientId: string, id: string, version: number, reason: string) =>
    apiRequest<{ data: EmrProblem }>(`${base(patientId)}/problems/${id}/entered-in-error`, { method: "POST", body: { version, reason } }).then(unwrap),
};
