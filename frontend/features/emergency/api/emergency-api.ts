import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AdmitBody, CompleteDetailsBody, NewCaseBody, NoteBody, NoteErrorBody, StatusBody, TriageBody } from "../schemas/emergency-schemas";
import type { IntimationBody, MlcBody } from "../schemas/mlc-schemas";
import type { CasesQuery, EmergencyCaseDetail, EmergencyCaseSummary, EmergencyNote, Mlc, MlcRegisterQuery, NurseTasks, NurseTasksQuery, PoliceIntimation } from "../types";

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

  mlcRegister: (query: MlcRegisterQuery) => apiRequest<Page<Mlc>>("/emergency/mlc", { query: { ...query } }),
  getMlc: (caseId: string) => apiRequest<{ data: Mlc | null }>(caseUrl(caseId, "/mlc")).then(unwrap),
  markMlc: (caseId: string, body: MlcBody, idempotencyKey?: string) => apiRequest<{ data: Mlc }>(caseUrl(caseId, "/mlc"), { method: "POST", body, idempotencyKey }).then(unwrap),
  updateMlc: (caseId: string, body: Omit<MlcBody, "type" | "reason"> & { version: number }) =>
    apiRequest<{ data: Mlc }>(caseUrl(caseId, "/mlc"), { method: "PATCH", body }).then(unwrap),
  markMlcError: (caseId: string, body: { version: number; reason: string }) =>
    apiRequest<{ data: Mlc }>(caseUrl(caseId, "/mlc/entered-in-error"), { method: "POST", body }).then(unwrap),
  addIntimation: (caseId: string, body: IntimationBody, idempotencyKey?: string) =>
    apiRequest<{ data: PoliceIntimation }>(caseUrl(caseId, "/mlc/intimations"), { method: "POST", body, idempotencyKey }).then(unwrap),
  setIntimationReference: (caseId: string, intimationId: string, body: { version: number; referenceNumber: string }) =>
    apiRequest<{ data: PoliceIntimation }>(caseUrl(caseId, `/mlc/intimations/${intimationId}`), { method: "PATCH", body }).then(unwrap),

  nurseTasks: (query: NurseTasksQuery) => apiRequest<{ data: NurseTasks }>("/nursing/tasks", { query: { ...query } }).then(unwrap),
};
