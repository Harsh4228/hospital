// Response types of the insurance module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const PAYER_KINDS = ["INSURER", "TPA", "CORPORATE", "SCHEME"] as const;
export type PayerKind = (typeof PAYER_KINDS)[number];
export const PAYER_KIND_LABELS: Record<PayerKind, string> = { INSURER: "Insurer", TPA: "TPA", CORPORATE: "Corporate", SCHEME: "Government scheme" };

export const RELATIONSHIPS = ["SELF", "SPOUSE", "CHILD", "PARENT", "OTHER"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const RELATIONSHIP_LABELS: Record<Relationship, string> = { SELF: "Self", SPOUSE: "Spouse", CHILD: "Child", PARENT: "Parent", OTHER: "Other" };

export type PreauthStatus = "DRAFT" | "SUBMITTED" | "QUERY" | "APPROVED" | "PARTIALLY_APPROVED" | "REJECTED";
export const PREAUTH_STATUS: Record<PreauthStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  SUBMITTED: { label: "Submitted", tone: "info" },
  QUERY: { label: "Query", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  PARTIALLY_APPROVED: { label: "Partly approved", tone: "warning" },
  REJECTED: { label: "Rejected", tone: "critical" },
};

export type ClaimStatus = "SUBMITTED" | "QUERY" | "SETTLED" | "PARTIALLY_SETTLED" | "REJECTED";
export const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: Tone }> = {
  SUBMITTED: { label: "Submitted", tone: "info" },
  QUERY: { label: "Query", tone: "warning" },
  SETTLED: { label: "Settled", tone: "success" },
  PARTIALLY_SETTLED: { label: "Partly settled", tone: "warning" },
  REJECTED: { label: "Rejected", tone: "critical" },
};

export interface PatientRef {
  id: string;
  mrn: string;
  fullName: string;
}

export interface PayerRef {
  id: string;
  name: string;
  code: string;
  kind: string;
}

export interface InsurancePayer {
  id: string;
  kind: PayerKind;
  name: string;
  code: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  version: number;
}

export interface InsurancePolicy {
  id: string;
  patientId: string;
  insurer: PayerRef | null;
  tpa: PayerRef | null;
  policyNumberLast4: string;
  memberId: string | null;
  sumInsuredMinor: number;
  validFrom: string;
  validTo: string;
  inForce: boolean;
  relationship: Relationship;
  primaryHolderName: string | null;
  isActive: boolean;
  version: number;
}

export interface PatientPolicies {
  data: InsurancePolicy[];
  registration: { category: string; insurerName: string | null; corporateName: string | null };
}

export interface PolicyBrief {
  id: string;
  policyNumberLast4: string;
  insurer: PayerRef | null;
  tpa: PayerRef | null;
  sumInsuredMinor: number;
}

export interface InsuranceDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface InsurancePreauth {
  id: string;
  preauthNumber: string;
  patient: PatientRef;
  policy: PolicyBrief;
  admissionId: string | null;
  admissionNumber: string | null;
  diagnosis: string;
  plannedProcedure: string | null;
  requestedMinor: number;
  approvedMinor: number | null;
  status: PreauthStatus;
  payerReference: string | null;
  queryNote: string | null;
  decisionNote: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  enhancements: {
    id: string;
    requestedMinor: number;
    reason: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    approvedMinor: number | null;
    decidedAt: string | null;
    decisionNote: string | null;
    createdAt: string;
  }[];
  documents: InsuranceDocument[];
  version: number;
}

export interface InsuranceClaim {
  id: string;
  claimNumber: string;
  patient: PatientRef;
  policy: PolicyBrief;
  preauth: { id: string; preauthNumber: string; approvedMinor: number | null } | null;
  billId: string;
  billNumber: string;
  billTotalMinor: number;
  claimedMinor: number;
  status: ClaimStatus;
  submittedAt: string;
  ageDays: number;
  queryNote: string | null;
  settledMinor: number | null;
  tdsMinor: number | null;
  disallowedMinor: number | null;
  disallowanceReason: string | null;
  settledOn: string | null;
  settlementReference: string | null;
  rejectionReason: string | null;
  closedAt: string | null;
  documents: InsuranceDocument[];
  version: number;
}

interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
}

export interface PayersQuery extends ListQuery {
  kind?: PayerKind;
}

export interface PreauthsQuery extends ListQuery {
  status?: PreauthStatus;
  patientId?: string;
}

export interface ClaimsQuery extends ListQuery {
  status?: ClaimStatus;
  patientId?: string;
  open?: boolean;
}

// Minimal shapes read from other modules' endpoints for the pickers.
export interface BillOption {
  id: string;
  billNumber: string | null;
  status: string;
  totalMinor: number;
  createdAt: string;
}

export interface AdmissionOption {
  id: string;
  admissionNumber: string;
  status: string;
  admittedAt: string;
}
