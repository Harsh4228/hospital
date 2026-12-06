// Response types of the portal module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).

export type LinkStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "LOCKED";

export interface PortalLink {
  id: string;
  status: LinkStatus;
  expiresAt: string;
  lastOpenedAt: string | null;
  openCount: number;
  createdAt: string;
  createdBy: { id: string; name: string | null } | null;
  revokedAt: string | null;
}

export interface NewPortalLink extends PortalLink {
  token: string;
}

type PaymentMode = "CASH" | "CARD" | "UPI" | "BANK_TRANSFER" | "ADVANCE";

export interface PortalView {
  hospital: { name: string; timezone: string; currency: string };
  patient: { fullName: string; mrn: string };
  account: {
    billedMinor: number;
    paidMinor: number;
    dueMinor: number;
    depositBalanceMinor: number;
    draftBills: number;
    unpaidBills: number;
    lastPaymentAt: string | null;
  };
  bills: {
    id: string;
    billNumber: string | null;
    finalisedAt: string | null;
    totalMinor: number;
    paidMinor: number;
    dueMinor: number;
    items: { name: string; quantity: number; totalMinor: number }[];
  }[];
  payments: {
    receiptNumber: string;
    kind: "PAYMENT" | "DEPOSIT" | "REFUND";
    mode: PaymentMode;
    amountMinor: number;
    receivedAt: string;
    billNumber: string | null;
  }[];
  appointments: {
    date: string;
    time: string | null;
    doctorName: string | null;
    tokenNumber: number;
    status: "BOOKED" | "CHECKED_IN" | "IN_CONSULTATION" | "COMPLETED" | "NO_SHOW" | "CANCELLED";
  }[];
  linkExpiresAt: string;
}

// ---- Portal extras ----

export type FamilyLinkStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "REVOKED";
export type FeedbackKind = "FEEDBACK" | "COMPLAINT";
export type FeedbackCategory = "DOCTOR" | "NURSING" | "FRONT_DESK" | "BILLING" | "CLEANLINESS" | "FOOD" | "WAITING_TIME" | "OTHER";
export type AppointmentStatus = PortalView["appointments"][number]["status"];

export interface PortalPatientRef {
  id: string;
  fullName: string;
  mrn: string;
}

export interface PortalFamilyLink {
  id: string;
  account: PortalPatientRef;
  member: PortalPatientRef;
  relation: string;
  status: FamilyLinkStatus;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  version: number;
}

export interface PortalFamilyMember {
  id: string;
  member: PortalPatientRef;
  relation: string;
  status: FamilyLinkStatus;
  requestedAt: string;
}

export interface PortalFeedback {
  id: string;
  patient: PortalPatientRef;
  sentByPatientId: string;
  appointmentId: string | null;
  kind: FeedbackKind;
  category: FeedbackCategory;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface PortalDepartment {
  id: string;
  name: string;
}

export interface PortalDoctor {
  id: string;
  fullName: string;
  specialty: string | null;
  department: { id: string; name: string | null } | null;
  onLeave: boolean;
  freeSlots: number;
}

export interface PortalSlots {
  date: string;
  doctor: { id: string; fullName: string };
  slots: { time: string; available: boolean }[];
}

export interface PortalBooking {
  id: string;
  date: string;
  time: string | null;
  doctorName: string | null;
  tokenNumber: number;
  status: AppointmentStatus;
  canCancel: boolean;
}

export interface PortalLabReportSummary {
  id: string;
  orderNumber: string;
  verifiedAt: string | null;
  doctorName: string | null;
  testCount: number;
  hasAbnormal: boolean;
}

export interface PortalLabReport {
  id: string;
  orderNumber: string;
  verifiedAt: string | null;
  doctorName: string | null;
  tests: { name: string; results: { name: string; value: string; unit: string | null; referenceRange: string | null; flag: "NORMAL" | "L" | "H" | "LL" | "HH" | null }[] }[];
}

export interface PortalPrescription {
  visitId: string;
  visitNumber: string;
  date: string;
  doctorName: string | null;
  diagnosis: string | null;
  advice: string | null;
  followUpDate: string | null;
  medicines: { medicine: string; dose: string; frequency: string; duration: string; instructions: string | null }[];
}

export interface PortalDischargeSummary {
  admissionNumber: string;
  admittedAt: string;
  dischargedAt: string | null;
  doctorName: string;
  departmentName: string | null;
  finalDiagnosis: string;
  treatmentGiven: string;
  conditionAtDischarge: string;
  followUpAdvice: string | null;
  medicinesAdvice: string | null;
  signedByName: string;
  signedAt: string;
}

export interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}

export const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  DOCTOR: "Doctor",
  NURSING: "Nursing care",
  FRONT_DESK: "Front desk",
  BILLING: "Billing",
  CLEANLINESS: "Cleanliness",
  FOOD: "Food",
  WAITING_TIME: "Waiting time",
  OTHER: "Something else",
};
