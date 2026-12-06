// Response types of the radiology API, written to match backend/openapi.yaml (RadiologyOrder*).
import type { Tone } from "@/shared/components/status-pill";

export const MODALITIES = ["XRAY", "CT", "MRI", "USG", "OTHER"] as const;
export type Modality = (typeof MODALITIES)[number];

export const ORDER_STATUSES = ["ORDERED", "SCHEDULED", "PERFORMED", "REPORTED", "VERIFIED", "CANCELLED"] as const;
export type RadiologyOrderStatus = (typeof ORDER_STATUSES)[number];

export const PRIORITIES = ["ROUTINE", "URGENT", "STAT"] as const;
export type Priority = (typeof PRIORITIES)[number];

export type RadiologySource = "OPD" | "IPD" | "WALK_IN";

export const MODALITY_LABELS: Record<Modality, string> = { XRAY: "X-ray", CT: "CT", MRI: "MRI", USG: "Ultrasound", OTHER: "Other" };
export const SOURCE_LABELS: Record<RadiologySource, string> = { OPD: "OPD", IPD: "Inpatient", WALK_IN: "Walk-in" };
export const PRIORITY_INFO: Record<Priority, { label: string; tone: Tone }> = {
  ROUTINE: { label: "Routine", tone: "neutral" },
  URGENT: { label: "Urgent", tone: "warning" },
  STAT: { label: "STAT", tone: "critical" },
};
export const STATUS_INFO: Record<RadiologyOrderStatus, { label: string; tone: Tone }> = {
  ORDERED: { label: "Ordered", tone: "info" },
  SCHEDULED: { label: "Scheduled", tone: "info" },
  PERFORMED: { label: "Performed", tone: "primary" },
  REPORTED: { label: "Draft report", tone: "warning" },
  VERIFIED: { label: "Released", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export interface PersonRef {
  id: string;
  name: string;
}

export interface RadiologyOrderSummary {
  id: string;
  accessionNumber: string;
  patient: { id: string; mrn: string; fullName: string };
  source: RadiologySource;
  studyName: string;
  modality: Modality;
  bodyPart: string | null;
  priority: Priority;
  orderingDoctorName: string | null;
  status: RadiologyOrderStatus;
  scheduledAt: string | null;
  scheduledRoom: string | null;
  performedAt: string | null;
  // PACS viewer link; null when no PACS is set up or the study has no images yet.
  viewerUrl: string | null;
  createdAt: string;
  version: number;
}

export interface RadiologyReport {
  status: "DRAFT" | "FINAL";
  findings: string;
  impression: string;
  reportedBy: PersonRef | null;
  reportedAt: string;
  verifiedBy: PersonRef | null;
  verifiedAt: string | null;
}

export interface RadiologyAddendum {
  id: string;
  text: string;
  reason: string | null;
  addedBy: PersonRef | null;
  addedAt: string;
}

export interface RadiologyOrder extends RadiologyOrderSummary {
  opdVisitId: string | null;
  admissionId: string | null;
  serviceId: string;
  clinicalNotes: string | null;
  orderingDoctorId: string | null;
  performedBy: PersonRef | null;
  technicianNote: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  billId: string | null;
  // Drafts are only shown to radiology staff; null otherwise.
  report: RadiologyReport | null;
  addenda: RadiologyAddendum[];
}

export interface RadiologyOrdersQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: RadiologyOrderStatus | "OPEN";
  modality?: Modality;
  patientId?: string;
}
