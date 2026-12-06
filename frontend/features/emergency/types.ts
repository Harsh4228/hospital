import type { Tone } from "@/shared/components/status-pill";

// Response types for the emergency feature, written to match backend/openapi.yaml
// (contract-check.ts fails `tsc` if they drift).

export const EMERGENCY_STATUSES = ["WAITING", "IN_TREATMENT", "ADMITTED", "DISCHARGED", "TRANSFERRED"] as const;
export type EmergencyStatus = (typeof EMERGENCY_STATUSES)[number];

export const EMERGENCY_STATUS: Record<EmergencyStatus, { label: string; tone: Tone }> = {
  WAITING: { label: "Waiting", tone: "warning" },
  IN_TREATMENT: { label: "In treatment", tone: "primary" },
  ADMITTED: { label: "Admitted", tone: "success" },
  DISCHARGED: { label: "Discharged", tone: "success" },
  TRANSFERRED: { label: "Transferred", tone: "neutral" },
};

export type Gender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";

export interface EmergencyCaseSummary {
  id: string;
  caseNumber: string;
  version: number;
  patientId: string;
  patientName: string;
  mrn: string;
  // Quick registration with placeholder details; the desk still has to complete them.
  detailsIncomplete: boolean;
  arrivalTime: string;
  triageLevel: number;
  triageName: string;
  targetMinutes: number;
  waitMinutes: number;
  // Still waiting and past the target; overdueText says by how much, in words.
  overdue: boolean;
  overdueText: string | null;
  chiefComplaint: string;
  assignedDoctorId: string | null;
  assignedDoctorName: string | null;
  status: EmergencyStatus;
  treatmentStartedAt: string | null;
  disposition: string | null;
  dischargedAt: string | null;
  admissionId: string | null;
  // Marked medico-legal (and not marked in error).
  isMlc: boolean;
}

export const MLC_TYPES = ["ROAD_ACCIDENT", "ASSAULT", "BURNS", "POISONING", "FALL", "OTHER"] as const;
export type MlcType = (typeof MLC_TYPES)[number];
export const MLC_TYPE_LABELS: Record<MlcType, string> = {
  ROAD_ACCIDENT: "Road accident",
  ASSAULT: "Assault",
  BURNS: "Burns",
  POISONING: "Poisoning",
  FALL: "Fall from height",
  OTHER: "Other",
};

export const INTIMATION_MODES = ["PHONE", "IN_PERSON", "WRITTEN"] as const;
export type IntimationMode = (typeof INTIMATION_MODES)[number];
export const INTIMATION_MODE_LABELS: Record<IntimationMode, string> = { PHONE: "By phone", IN_PERSON: "In person", WRITTEN: "In writing" };

export interface PoliceIntimation {
  id: string;
  policeStation: string;
  officerName: string | null;
  officerBadge: string | null;
  intimatedAt: string;
  mode: IntimationMode;
  referenceNumber: string | null;
  version: number;
}

export interface Mlc {
  id: string;
  mlcNumber: string;
  caseId: string;
  caseNumber: string | null;
  patient: { id?: string; mrn?: string; fullName?: string };
  type: MlcType;
  reason: string;
  injuryDescription: string | null;
  broughtByName: string | null;
  broughtByRelation: string | null;
  broughtByPhone: string | null;
  markedAt: string;
  markedByName: string | null;
  enteredInError: boolean;
  errorReason: string | null;
  policeIntimated: boolean;
  intimations: PoliceIntimation[];
  version: number;
}

export interface MlcRegisterQuery {
  page: number;
  pageSize: number;
  search?: string;
  type?: MlcType;
  from?: string;
  to?: string;
  sort?: string;
}

export interface EmergencyNote {
  id: string;
  caseId: string;
  version: number;
  note: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  isEnteredInError: boolean;
  errorReason: string | null;
  errorMarkedByName: string | null;
  errorMarkedAt: string | null;
}

export interface EmergencyCaseDetail extends EmergencyCaseSummary {
  triageNotes: string | null;
  triagedAt: string | null;
  triagedByName: string | null;
  dispositionNotes: string | null;
  notes: EmergencyNote[];
}

export interface CasesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: "OPEN" | "ALL" | EmergencyStatus;
  triageLevel?: number;
}

export type NurseShift = "MORNING" | "EVENING" | "NIGHT";
export type NurseTaskState = "GIVEN" | "HELD" | "MISSED" | "OVERDUE" | "DUE" | "UPCOMING";

export const TASK_STATE: Record<NurseTaskState, { label: string; tone: Tone }> = {
  OVERDUE: { label: "Overdue", tone: "critical" },
  MISSED: { label: "Missed", tone: "critical" },
  DUE: { label: "Due now", tone: "warning" },
  UPCOMING: { label: "Later", tone: "info" },
  GIVEN: { label: "Given", tone: "success" },
  HELD: { label: "Held", tone: "neutral" },
};

export interface NurseTaskPatient {
  wardId?: string | null;
  wardName?: string;
  admissionId: string;
  admissionNumber: string;
  patientId: string;
  patientName: string;
  mrn: string;
  bedCode: string;
  doses: { orderId: string; medicine: string; dose: string; route: string; frequency: string; dueTime: string; state: NurseTaskState }[];
  // As-needed orders, and orders whose frequency could not be read.
  unscheduled: { orderId: string; medicine: string; dose: string; frequency: string; reason: string }[];
  vitals: { lastRecordedAt: string | null; intervalHours: number; due: { dueTime: string; state: NurseTaskState }[] };
}

export interface NurseTasks {
  shift: NurseShift;
  shiftLabel: string;
  date: string;
  shiftStart: string;
  shiftEnd: string;
  wards: { id: string; name: string }[];
  groups: { wardId: string | null; wardName: string; patients: NurseTaskPatient[] }[];
}

export interface NurseTasksQuery {
  shift?: NurseShift;
  date?: string;
  wardId?: string;
}
