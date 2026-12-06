import { apiRequest, type Page } from "@/shared/lib/api-client";
import type {
  AuditResult,
  AuditsQuery,
  ChecklistsQuery,
  Incident,
  IncidentReceipt,
  IncidentSeverity,
  IncidentStatus,
  IncidentsQuery,
  IncidentType,
  IndicatorsQuery,
  QualityAudit,
  QualityChecklist,
  QualityDashboard,
  QualityIndicator,
  QualityIndicatorTrend,
  QualityIndicatorValue,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface IncidentBody {
  type: IncidentType;
  severity: IncidentSeverity;
  occurredAt: string;
  location: string;
  patientId: string | null;
  description: string;
  anonymous: boolean;
}

export interface IncidentUpdateBody {
  version: number;
  status?: IncidentStatus;
  rcaNotes?: string | null;
  closureNote?: string | null;
}

export interface CapaBody {
  action: string;
  owner: string;
  dueOn: string;
}

export interface IndicatorBody {
  code: string;
  name: string;
  numeratorDefinition: string;
  denominatorDefinition: string;
  multiplier: number;
  unit: string;
  target: number;
  direction: "HIGHER_BETTER" | "LOWER_BETTER";
}

export interface ValueBody {
  month: string;
  numerator: number;
  denominator: number;
  note: string | null;
  version?: number;
}

export interface ChecklistBody {
  name: string;
  description: string | null;
  items: string[];
}

export interface AuditBody {
  checklistId: string;
  departmentId: string;
  auditDate: string;
  responses: { itemId: string; result: AuditResult; note: string | null }[];
  note: string | null;
}

export const qualityApi = {
  dashboard: () => apiRequest<{ data: QualityDashboard }>("/quality/dashboard").then(unwrap),

  reportIncident: (body: IncidentBody, idempotencyKey?: string) =>
    apiRequest<{ data: IncidentReceipt }>("/quality/incidents", { method: "POST", body, idempotencyKey }).then(unwrap),
  listIncidents: (query: IncidentsQuery) => apiRequest<Page<Incident>>("/quality/incidents", { query: { ...query } }),
  getIncident: (id: string) => apiRequest<{ data: Incident }>(`/quality/incidents/${id}`).then(unwrap),
  updateIncident: (id: string, body: IncidentUpdateBody) => apiRequest<{ data: Incident }>(`/quality/incidents/${id}`, { method: "PATCH", body }).then(unwrap),
  addCapa: (id: string, body: CapaBody, idempotencyKey?: string) =>
    apiRequest<{ data: Incident }>(`/quality/incidents/${id}/capas`, { method: "POST", body, idempotencyKey }).then(unwrap),
  setCapaDone: (id: string, capaId: string, version: number, done: boolean) =>
    apiRequest<{ data: Incident }>(`/quality/incidents/${id}/capas/${capaId}`, { method: "PATCH", body: { version, done } }).then(unwrap),

  listIndicators: (query: IndicatorsQuery) => apiRequest<Page<QualityIndicator>>("/quality/indicators", { query: { ...query } }),
  createIndicator: (body: IndicatorBody, idempotencyKey?: string) =>
    apiRequest<{ data: QualityIndicator }>("/quality/indicators", { method: "POST", body, idempotencyKey }).then(unwrap),
  indicatorValues: (id: string) => apiRequest<{ data: QualityIndicatorTrend }>(`/quality/indicators/${id}/values`).then(unwrap),
  recordValue: (id: string, body: ValueBody, idempotencyKey?: string) =>
    apiRequest<{ data: QualityIndicatorValue }>(`/quality/indicators/${id}/values`, { method: "POST", body, idempotencyKey }).then(unwrap),

  listChecklists: (query: ChecklistsQuery) => apiRequest<Page<QualityChecklist>>("/quality/checklists", { query: { ...query } }),
  createChecklist: (body: ChecklistBody, idempotencyKey?: string) =>
    apiRequest<{ data: QualityChecklist }>("/quality/checklists", { method: "POST", body, idempotencyKey }).then(unwrap),

  listAudits: (query: AuditsQuery) => apiRequest<Page<QualityAudit>>("/quality/audits", { query: { ...query } }),
  conductAudit: (body: AuditBody, idempotencyKey?: string) =>
    apiRequest<{ data: QualityAudit }>("/quality/audits", { method: "POST", body, idempotencyKey }).then(unwrap),
};
