import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AiDraftResult, AiFeature, AiLanguage, AiRequestLog, AiStatus, AiUsage, ConsultNoteDraft, DischargeSummaryDraft, LabExplanationDraft } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface AiRequestsQuery {
  page: number;
  pageSize: number;
  feature?: AiFeature;
  from?: string;
  to?: string;
}

export const aiApi = {
  status: () => apiRequest<{ data: AiStatus }>("/ai/status").then(unwrap),
  dischargeSummary: (admissionId: string) =>
    apiRequest<{ data: AiDraftResult<DischargeSummaryDraft> }>("/ai/drafts/discharge-summary", { method: "POST", body: { admissionId } }).then(unwrap),
  consultNote: (text: string, patientId: string | null) =>
    apiRequest<{ data: AiDraftResult<ConsultNoteDraft> }>("/ai/drafts/consult-note", { method: "POST", body: { text, patientId } }).then(unwrap),
  labExplanation: (labOrderId: string, language: AiLanguage) =>
    apiRequest<{ data: AiDraftResult<LabExplanationDraft> }>("/ai/drafts/lab-explanation", { method: "POST", body: { labOrderId, language } }).then(unwrap),
  listRequests: (query: AiRequestsQuery) => apiRequest<Page<AiRequestLog>>("/ai/requests", { query: { ...query } }),
  usage: (query: { from?: string; to?: string }) => apiRequest<{ data: AiUsage }>("/ai/usage", { query: { ...query } }).then(unwrap),
};
