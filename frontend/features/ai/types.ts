// API response types for the ai feature, written to match backend/openapi.yaml.
export type AiFeature = "DISCHARGE_SUMMARY" | "CONSULT_NOTE" | "LAB_EXPLANATION";
export type AiLanguage = "en" | "hi";

export interface AiStatus {
  enabled: boolean;
  reason: string | null;
  model: string | null;
}

export interface DischargeSummaryDraft {
  finalDiagnosis: string;
  treatmentGiven: string;
  conditionAtDischarge: string;
  followUpAdvice: string;
  medicinesAdvice: string;
}

export interface ConsultNoteDraft {
  complaints: string;
  examination: string;
  diagnosis: string;
  advice: string;
}

export interface LabExplanationDraft {
  explanation: string;
  language: AiLanguage;
}

// Every answer is a draft for a clinician to review; isDraft is always true.
export interface AiDraftResult<T> {
  draft: T;
  model: string;
  isDraft: true;
}

export interface AiRequestLog {
  id: string;
  feature: AiFeature;
  userId: string;
  patientId: string | null;
  sourceId: string | null;
  model: string;
  status: "SUCCEEDED" | "FAILED";
  errorCode: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  createdAt: string;
}

export interface AiUsageRow {
  day?: string;
  feature: AiFeature;
  count: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AiUsage {
  from: string;
  to: string;
  totals: AiUsageRow[];
  days: AiUsageRow[];
}

export const FEATURE_LABELS: Record<AiFeature, string> = {
  DISCHARGE_SUMMARY: "Discharge summary draft",
  CONSULT_NOTE: "Consultation note split",
  LAB_EXPLANATION: "Lab report explanation",
};
