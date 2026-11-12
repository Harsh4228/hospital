import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AdmitBody, CompleteDetailsBody, NewCaseBody, NoteBody, NoteErrorBody, StatusBody, TriageBody } from "../schemas/emergency-schemas";
import type { CasesQuery, EmergencyCaseDetail, EmergencyCaseSummary, EmergencyNote, NurseTasks, NurseTasksQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;
const caseUrl = (id: string, path = "") => `/emergency/cases/${id}${path}`;

export const emergencyApi = {
  listCases: (query: CasesQuery) => apiRequest<Page<EmergencyCaseSummary>>("/emergency/cases", { query: { ...query } }),
  getCase: (id: string) => apiRequest<{ data: EmergencyCaseDetail }>(caseUrl(id)).then(unwrap),
  createCase: (body: NewCaseBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmergencyCaseDetail }>("/emergency/cases", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateTriage: (id: string, body: TriageBody) => apiRequest<{ data: EmergencyCaseDetail }>(caseUrl(id, "/triage"), { method: "PATCH", body }).then(unwrap),
  addNote: (id: string, body: NoteBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmergencyNote }>(caseUrl(id, "/notes"), { method: "POST", body, idempotencyKey }).then(unwrap),
  markNoteInError: (id: string, noteId: string, body: NoteErrorBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmergencyNote }>(caseUrl(id, `/notes/${noteId}/entered-in-error`), { method: "POST", body, idempotencyKey }).then(unwrap),
  completeDetails: (id: string, body: CompleteDetailsBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmergencyCaseDetail }>(caseUrl(id, "/complete-details"), { method: "POST", body, idempotencyKey }).then(unwrap),
  updateStatus: (id: string, body: StatusBody) => apiRequest<{ data: EmergencyCaseDetail }>(caseUrl(id, "/status"), { method: "PATCH", body }).then(unwrap),
  admit: (id: string, body: AdmitBody, idempotencyKey?: string) =>
    apiRequest<{ data: EmergencyCaseDetail }>(caseUrl(id, "/admit"), { method: "POST", body, idempotencyKey }).then(unwrap),

  nurseTasks: (query: NurseTasksQuery) => apiRequest<{ data: NurseTasks }>("/nursing/tasks", { query: { ...query } }).then(unwrap),
};
