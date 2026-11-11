import type { Tone } from "@/shared/components/status-pill";

export const OPD_VISIT_STATUSES = ["IN_PROGRESS", "COMPLETED"] as const;
export type OpdVisitStatus = (typeof OPD_VISIT_STATUSES)[number];

export const OPD_STATUS: Record<OpdVisitStatus, { label: string; tone: Tone }> = {
  IN_PROGRESS: { label: "In progress", tone: "primary" },
  COMPLETED: { label: "Completed", tone: "success" },
};

export type VisitType = "NEW" | "FOLLOW_UP";
export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  NEW: "New visit",
  FOLLOW_UP: "Follow-up",
};

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface DoctorRef {
  id: string;
  name: string | null;
}

export interface OpdMedicineItem {
  id: string;
  medicine: string;
  dose: string;
  frequency: string;
  duration: string;
  instructions: string | null;
}

export interface OpdOrderItem {
  id: string;
  serviceId: string;
  code: string;
  name: string;
  category: "CONSULTATION" | "PROCEDURE" | "ROOM" | "LAB_TEST" | "IMAGING" | "OTHER";
  note: string | null;
}

export interface OpdVisitSummary {
  id: string;
  visitNumber: string;
  status: OpdVisitStatus;
  patient: PatientRef;
  doctor: DoctorRef;
  visitType: VisitType;
  orderCount: number;
  startedAt: string;
  completedAt: string | null;
  billId: string | null;
  version: number;
}

export interface OpdVisit extends OpdVisitSummary {
  appointmentId: string;
  patientDetails: {
    gender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
    dateOfBirth: string;
  };
  doctorDetails: {
    qualifications: string | null;
    specialty: string | null;
    registrationNumber: string | null;
  };
  complaints: string | null;
  examination: string | null;
  diagnosis: string | null;
  advice: string | null;
  followUpDate: string | null;
  admissionAdvised: boolean;
  admissionReason: string | null;
  medicines: OpdMedicineItem[];
  orders: OpdOrderItem[];
  completedBy: DoctorRef | null;
}

export interface OpdVisitsQuery {
  page: number;
  pageSize: number;
  sort?: string;
  date?: string;
  doctorId?: string;
  patientId?: string;
  status?: OpdVisitStatus;
  toBill?: boolean;
}

