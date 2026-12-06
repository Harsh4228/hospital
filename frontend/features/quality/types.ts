// Response types of the quality module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const INCIDENT_TYPES = ["MEDICATION_ERROR", "FALL", "NEEDLE_STICK", "NEAR_MISS", "ADVERSE_DRUG_REACTION", "EQUIPMENT", "OTHER"] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];
export const TYPE_LABELS: Record<IncidentType, string> = {
  MEDICATION_ERROR: "Medication error",
  FALL: "Fall",
  NEEDLE_STICK: "Needle-stick injury",
  NEAR_MISS: "Near miss",
  ADVERSE_DRUG_REACTION: "Adverse drug reaction",
  EQUIPMENT: "Equipment",
  OTHER: "Other",
};

export const SEVERITIES = ["NO_HARM", "MILD", "MODERATE", "SEVERE", "DEATH"] as const;
export type IncidentSeverity = (typeof SEVERITIES)[number];
export const SEVERITY: Record<IncidentSeverity, { label: string; tone: Tone }> = {
  NO_HARM: { label: "No harm", tone: "neutral" },
  MILD: { label: "Mild", tone: "info" },
  MODERATE: { label: "Moderate", tone: "warning" },
  SEVERE: { label: "Severe", tone: "critical" },
  DEATH: { label: "Death", tone: "critical" },
};

export const INCIDENT_STATUSES = ["REPORTED", "UNDER_REVIEW", "RCA", "CLOSED"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const INCIDENT_STATUS: Record<IncidentStatus, { label: string; tone: Tone }> = {
  REPORTED: { label: "Reported", tone: "info" },
  UNDER_REVIEW: { label: "Under review", tone: "warning" },
  RCA: { label: "Root cause analysis", tone: "primary" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export type TargetStatus = "MET" | "NOT_MET" | "NO_DATA";
export const TARGET_STATUS: Record<TargetStatus, { label: string; tone: Tone }> = {
  MET: { label: "Target met", tone: "success" },
  NOT_MET: { label: "Off target", tone: "warning" },
  NO_DATA: { label: "No data", tone: "neutral" },
};

export type AuditResult = "YES" | "NO" | "NOT_APPLICABLE";
export const RESULT_LABELS: Record<AuditResult, string> = { YES: "Yes", NO: "No", NOT_APPLICABLE: "Not applicable" };

export interface IncidentCapa {
  id: string;
  action: string;
  owner: string;
  dueOn: string;
  done: boolean;
  doneAt: string | null;
  doneByName: string | null;
  overdue: boolean;
  version: number;
}

export interface Incident {
  id: string;
  incidentNumber: string;
  type: IncidentType;
  severity: IncidentSeverity;
  occurredAt: string;
  location: string;
  patient: { id: string; mrn: string; fullName: string } | null;
  description: string;
  anonymous: boolean;
  reportedByName: string | null;
  status: IncidentStatus;
  rcaNotes: string | null;
  closedAt: string | null;
  closureNote: string | null;
  capas: IncidentCapa[];
  createdAt: string;
  version: number;
}

export interface IncidentReceipt {
  id: string;
  incidentNumber: string;
  status: IncidentStatus;
  anonymous: boolean;
}

export interface QualityIndicatorValue {
  id: string;
  month: string;
  numerator: number;
  denominator: number;
  rate: number | null;
  status: TargetStatus;
  note: string | null;
  version: number;
}

export interface QualityIndicator {
  id: string;
  code: string;
  name: string;
  numeratorDefinition: string;
  denominatorDefinition: string;
  multiplier: number;
  unit: string;
  target: number;
  direction: "HIGHER_BETTER" | "LOWER_BETTER";
  frequency: "MONTHLY";
  isActive: boolean;
  latest: QualityIndicatorValue | null;
  version: number;
}

export interface QualityIndicatorTrend {
  indicator: QualityIndicator;
  values: QualityIndicatorValue[];
}

export interface QualityChecklist {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  items: { id: string; position: number; text: string }[];
  version: number;
}

export interface QualityAudit {
  id: string;
  checklistId: string;
  checklistName: string;
  department: { id: string; name: string | null };
  auditDate: string;
  auditedByName: string | null;
  compliantCount: number;
  applicableCount: number;
  compliancePct: number | null;
  note: string | null;
  responses: { position: number; itemText: string; result: AuditResult; note: string | null }[];
  createdAt: string;
}

export interface QualityDashboard {
  openIncidents: { severity: IncidentSeverity; count: number }[];
  openIncidentsTotal: number;
  overdueCapas: { id: string; incidentId: string; incidentNumber: string; action: string; owner: string; dueOn: string }[];
  indicatorsOffTarget: QualityIndicator[];
}

interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
}

export interface IncidentsQuery extends ListQuery {
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  open?: "true";
}

export type IndicatorsQuery = ListQuery;
export type ChecklistsQuery = ListQuery;
export interface AuditsQuery extends ListQuery {
  checklistId?: string;
}
