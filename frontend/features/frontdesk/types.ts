// Response types of the front desk module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface FrontdeskSummary {
  freeBeds: number;
  totalBeds: number;
  visitorsInside: number;
}

export interface BedAvailability {
  wards: { wardId: string; wardName: string; free: number; occupied: number; reserved: number; cleaning: number; total: number }[];
  totals: { free: number; total: number };
}

// Doctors working today; the same shape as the appointments module's DoctorDay.
export interface DoctorDay {
  id: string;
  fullName: string;
  specialty: string | null;
  department: { id: string; name: string | null } | null;
  onLeave: boolean;
  sessions: { start: string; end: string; slotMinutes: number; room: string | null }[];
  slots: number;
  booked: number;
  walkIns: number;
}

export const APPOINTMENT_STATUS_WORDS: Record<string, { label: string; tone: Tone }> = {
  BOOKED: { label: "Booked", tone: "info" },
  CHECKED_IN: { label: "Waiting", tone: "warning" },
  IN_CONSULTATION: { label: "With doctor", tone: "primary" },
  COMPLETED: { label: "Seen", tone: "success" },
  NO_SHOW: { label: "Did not come", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export interface PatientLocation {
  patient: { id: string; mrn: string; fullName: string; gender: string };
  deceased: boolean;
  admission: {
    admissionId: string;
    admissionNumber: string;
    wardName: string;
    roomName: string | null;
    bedCode: string;
    doctorName: string | null;
    admittedAt: string;
  } | null;
  emergency: { caseId: string; caseNumber: string; status: "WAITING" | "IN_TREATMENT"; arrivalTime: string } | null;
  appointments: {
    id: string;
    doctorName: string | null;
    time: string | null;
    room: string | null;
    tokenNumber: number;
    status: "BOOKED" | "CHECKED_IN" | "IN_CONSULTATION" | "COMPLETED" | "NO_SHOW" | "CANCELLED";
  }[];
}

export const PASS_STATUSES = ["ISSUED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED", "EXPIRED"] as const;
export type PassStatus = (typeof PASS_STATUSES)[number];
export const PASS_STATUS: Record<PassStatus, { label: string; tone: Tone }> = {
  ISSUED: { label: "Not yet in", tone: "info" },
  CHECKED_IN: { label: "Inside", tone: "primary" },
  CHECKED_OUT: { label: "Left", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};

export const PASS_KINDS = ["VISITOR", "ATTENDANT"] as const;
export type PassKind = (typeof PASS_KINDS)[number];
export const PASS_KIND_LABELS: Record<PassKind, string> = { VISITOR: "Visitor", ATTENDANT: "Attendant" };

export interface VisitorPass {
  id: string;
  passNumber: string;
  kind: PassKind;
  patient: PatientRef;
  admissionId: string | null;
  visitorName: string;
  relation: string | null;
  visitorPhone: string | null;
  status: PassStatus;
  validFrom: string;
  validUntil: string;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  note: string | null;
  createdAt: string;
  version: number;
}

export interface PassesQuery {
  page: number;
  pageSize: number;
  status?: PassStatus | "ACTIVE";
  kind?: PassKind;
  patientId?: string;
}

// Visitors allowed at once per patient; the API enforces it.
export const MAX_ACTIVE_VISITORS = 2;
