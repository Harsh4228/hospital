// Response types of the blood bank module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const BLOOD_GROUPS = ["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export const GROUP_LABELS: Record<BloodGroup, string> = { A_POS: "A+", A_NEG: "A−", B_POS: "B+", B_NEG: "B−", AB_POS: "AB+", AB_NEG: "AB−", O_POS: "O+", O_NEG: "O−" };

export const COMPONENTS = ["WHOLE_BLOOD", "PRBC", "FFP", "PLATELETS", "CRYO"] as const;
export type BloodComponent = (typeof COMPONENTS)[number];
export const COMPONENT_LABELS: Record<BloodComponent, string> = {
  WHOLE_BLOOD: "Whole blood",
  PRBC: "Packed red cells",
  FFP: "Fresh frozen plasma",
  PLATELETS: "Platelets",
  CRYO: "Cryoprecipitate",
};
export const COMPONENT_SHORT: Record<BloodComponent, string> = { WHOLE_BLOOD: "WB", PRBC: "PRBC", FFP: "FFP", PLATELETS: "PLT", CRYO: "Cryo" };

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface BloodDonor {
  id: string;
  donorNumber: string;
  fullName: string;
  phone: string;
  gender: string | null;
  bloodGroup: BloodGroup;
  dateOfBirth: string;
  lastDonationAt: string | null;
  deferredUntil: string | null;
  deferralReason: string | null;
  isActive: boolean;
  eligibility: { eligible: boolean; reason: string | null; nextEligibleOn: string | null };
  createdAt: string;
  version: number;
}

export type UnitStatus = "QUARANTINE" | "AVAILABLE" | "ISSUED" | "DISCARDED";
export const UNIT_STATUS: Record<UnitStatus, { label: string; tone: Tone }> = {
  QUARANTINE: { label: "Awaiting screening", tone: "info" },
  AVAILABLE: { label: "In stock", tone: "success" },
  ISSUED: { label: "Issued", tone: "neutral" },
  DISCARDED: { label: "Discarded", tone: "neutral" },
};

export interface BloodUnit {
  id: string;
  bagNumber: string;
  donationId: string;
  component: BloodComponent;
  bloodGroup: BloodGroup;
  volumeMl: number;
  collectedAt: string;
  expiresAt: string;
  status: UnitStatus;
  expired: boolean;
  nearExpiry: boolean;
  issuedAt: string | null;
  issuedToPatientId: string | null;
  requestId: string | null;
  discardedAt: string | null;
  discardReason: string | null;
  version: number;
}

export type ScreeningStatus = "PENDING" | "NON_REACTIVE" | "REACTIVE";
export const SCREENING_STATUS: Record<ScreeningStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "Screening pending", tone: "info" },
  NON_REACTIVE: { label: "Non-reactive", tone: "success" },
  REACTIVE: { label: "Reactive", tone: "critical" },
};

export interface BloodDonation {
  id: string;
  donor: { id: string; donorNumber: string; fullName: string; bloodGroup: BloodGroup };
  kind: "WHOLE_BLOOD" | "APHERESIS";
  donatedAt: string;
  volumeMl: number;
  hemoglobinGdl: number | null;
  weightKg: number | null;
  screeningStatus: ScreeningStatus;
  screenedAt: string | null;
  screeningNote: string | null;
  note: string | null;
  units: BloodUnit[];
  version: number;
}

export interface BloodStockCell {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  available: number;
  nearExpiry: number;
  expired: number;
  quarantine: number;
}

export interface BloodStock {
  cells: BloodStockCell[];
  totals: { available: number; nearExpiry: number; expired: number; quarantine: number; openRequests: number };
}

export const URGENCIES = ["ROUTINE", "URGENT", "EMERGENCY"] as const;
export type Urgency = (typeof URGENCIES)[number];
export const URGENCY: Record<Urgency, { label: string; tone: Tone }> = {
  ROUTINE: { label: "Routine", tone: "neutral" },
  URGENT: { label: "Urgent", tone: "warning" },
  EMERGENCY: { label: "Emergency", tone: "critical" },
};

export type RequestStatus = "OPEN" | "FULFILLED" | "CANCELLED";
export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  OPEN: { label: "Open", tone: "primary" },
  FULFILLED: { label: "Issued", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export type ReactionSeverity = "MILD" | "MODERATE" | "SEVERE";
export const SEVERITY_LABELS: Record<ReactionSeverity, string> = { MILD: "Mild", MODERATE: "Moderate", SEVERE: "Severe" };

export interface BloodRequest {
  id: string;
  requestNumber: string;
  patient: PatientRef;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsRequested: number;
  unitsIssued: number;
  urgency: Urgency;
  status: RequestStatus;
  indication: string | null;
  requiredBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  crossmatches: {
    id: string;
    unitId: string;
    bagNumber: string;
    bloodGroup: BloodGroup;
    result: "COMPATIBLE" | "INCOMPATIBLE";
    testedBy: { id: string; name: string | null };
    testedAt: string;
    note: string | null;
  }[];
  issuedUnits: { id: string; bagNumber: string; bloodGroup: BloodGroup; component: BloodComponent; issuedAt: string | null; issuedByName: string | null }[];
  reactions: { id: string; unitId: string; bagNumber: string; reaction: string; severity: ReactionSeverity; occurredAt: string; note: string | null }[];
  version: number;
}

export interface DonorsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  bloodGroup?: BloodGroup;
  eligible?: "true";
}

export interface UnitsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: UnitStatus;
  bloodGroup?: BloodGroup;
  component?: BloodComponent;
  nearExpiry?: "true";
  forRequest?: string;
}

export interface RequestsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: RequestStatus;
  urgency?: Urgency;
  patientId?: string;
}
