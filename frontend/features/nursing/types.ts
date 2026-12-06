// Response types of the nursing module, written to match backend/openapi.yaml: NursingHandover,
// WardHandoverList, IoEntry, IoChart. Nurse tasks are in the emergency feature.
import type { Tone } from "@/shared/components/status-pill";

export const NURSING_SHIFTS = ["MORNING", "EVENING", "NIGHT"] as const;
export type NursingShift = (typeof NURSING_SHIFTS)[number];
export const SHIFT_LABELS: Record<NursingShift, string> = {
  MORNING: "Morning 08:00–14:00",
  EVENING: "Evening 14:00–20:00",
  NIGHT: "Night 20:00–08:00",
};

export type HandoverStatus = "WAITING" | "ACKNOWLEDGED";
export const HANDOVER_STATUS: Record<HandoverStatus, { label: string; tone: Tone }> = {
  WAITING: { label: "Waiting for acknowledgement", tone: "warning" },
  ACKNOWLEDGED: { label: "Acknowledged", tone: "success" },
};

export interface StaffRef {
  id: string;
  name: string;
}

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface NursingHandover {
  id: string;
  admissionId: string;
  patientId: string;
  shift: NursingShift;
  shiftLabel: string;
  shiftDate: string;
  wardName: string;
  bedCode: string;
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  handedBy: StaffRef;
  receivedBy: StaffRef;
  status: HandoverStatus;
  acknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface PendingHandover extends NursingHandover {
  patient: PatientRef;
}

export interface WardHandoverPatient {
  admissionId: string;
  patient: PatientRef;
  bedCode: string;
  roomName: string;
  admittedAt: string;
  lastHandover: NursingHandover | null;
  handedOverThisShift: boolean;
}

export interface WardHandoverList {
  wards: { id: string; name: string }[];
  ward: { id: string; name: string } | null;
  shift: NursingShift;
  shiftLabel: string;
  shiftDate: string;
  patients: WardHandoverPatient[];
}

export const IO_KINDS = ["INTAKE", "OUTPUT"] as const;
export type IoKind = (typeof IO_KINDS)[number];
export const INTAKE_ROUTES = ["ORAL", "IV", "TUBE"] as const;
export const OUTPUT_ROUTES = ["URINE", "DRAIN", "VOMIT", "STOOL"] as const;
export type IoRoute = (typeof INTAKE_ROUTES)[number] | (typeof OUTPUT_ROUTES)[number];
export const ROUTES_FOR: Record<IoKind, readonly IoRoute[]> = { INTAKE: INTAKE_ROUTES, OUTPUT: OUTPUT_ROUTES };
export const IO_KIND_LABELS: Record<IoKind, string> = { INTAKE: "Intake", OUTPUT: "Output" };
export const IO_ROUTE_LABELS: Record<IoRoute, string> = { ORAL: "Oral", IV: "IV", TUBE: "Tube feed", URINE: "Urine", DRAIN: "Drain", VOMIT: "Vomit", STOOL: "Stool" };
export const MAX_ENTRY_ML = 5000;

export interface IoEntry {
  id: string;
  admissionId: string;
  recordedAt: string;
  kind: IoKind;
  route: IoRoute;
  volumeMl: number;
  note: string | null;
  enteredInError: boolean;
  errorReason: string | null;
  errorAt: string | null;
  recordedBy: string | null;
  createdAt: string;
  version: number;
}

export interface IoTotals {
  intake: { ORAL: number; IV: number; TUBE: number; total: number };
  output: { URINE: number; DRAIN: number; VOMIT: number; STOOL: number; total: number };
  balanceMl: number;
}

export interface IoChart {
  date: string;
  timezone: string;
  dayStart: string;
  dayEnd: string;
  admission: { id: string; admissionNumber: string; status: string; wardName: string; bedCode: string };
  patient: PatientRef;
  entries: IoEntry[];
  totals: IoTotals;
}
