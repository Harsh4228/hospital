// Matches backend/openapi.yaml: OtTheatre, OtSurgery, OtSchedule, OtChecklistPhase.

export const SURGERY_STATUSES = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type SurgeryStatus = (typeof SURGERY_STATUSES)[number];

export const SURGERY_STATUS: Record<SurgeryStatus, { label: string; tone: "info" | "primary" | "success" | "neutral" }> = {
  SCHEDULED: { label: "Scheduled", tone: "info" },
  IN_PROGRESS: { label: "In theatre", tone: "primary" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const PRIORITIES = ["ELECTIVE", "EMERGENCY"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { ELECTIVE: "Planned", EMERGENCY: "Emergency" };

export const ANAESTHESIA_TYPES = ["GENERAL", "SPINAL", "EPIDURAL", "REGIONAL_BLOCK", "LOCAL", "SEDATION"] as const;
export type AnaesthesiaType = (typeof ANAESTHESIA_TYPES)[number];
export const ANAESTHESIA_LABELS: Record<AnaesthesiaType, string> = {
  GENERAL: "General",
  SPINAL: "Spinal",
  EPIDURAL: "Epidural",
  REGIONAL_BLOCK: "Regional block",
  LOCAL: "Local",
  SEDATION: "Sedation",
};

export interface OtTheatre {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  version: number;
}

export interface OtChecklistPhase {
  phase: "SIGN_IN" | "TIME_OUT" | "SIGN_OUT";
  label: string;
  complete: boolean;
  items: { key: string; label: string; done: boolean; byName: string | null; at: string | null }[];
}

export interface OtNotes {
  findings: string | null;
  procedureDone: string | null;
  implants: string | null;
  bloodLossMl: number | null;
  complications: string | null;
  asaGrade: number | null;
  airway: string | null;
  anaesthesiaDrugs: string | null;
  anaesthesiaStart: string | null;
  anaesthesiaEnd: string | null;
}

export interface OtSurgery {
  id: string;
  surgeryNumber: string;
  patient: { id?: string; mrn?: string; fullName?: string };
  admissionId: string | null;
  theatre: { id: string; code: string; name: string };
  surgeon: { id: string; name: string };
  anaesthetist: { id: string; name: string } | null;
  procedureName: string;
  anaesthesiaType: string | null;
  priority: Priority;
  plannedStart: string;
  plannedEnd: string;
  plannedMinutes: number;
  status: SurgeryStatus;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  checklist: OtChecklistPhase[];
  notes: OtNotes & { writtenByName: string | null };
  addenda: { id: string; note: string; authorName: string | null; createdAt: string }[];
  version: number;
}

export interface OtSchedule {
  date: string;
  timezone: string;
  theatres: OtTheatre[];
  surgeries: OtSurgery[];
}
