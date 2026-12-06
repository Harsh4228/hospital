import { apiRequest, apiUrl, type Page } from "@/shared/lib/api-client";
import type {
  AdmissionOption,
  BillOption,
  ClaimsQuery,
  InsuranceClaim,
  InsurancePayer,
  InsurancePolicy,
  InsurancePreauth,
  PatientPolicies,
  PayerKind,
  PayersQuery,
  PreauthsQuery,
  Relationship,
} from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface PayerBody {
  kind: PayerKind;
  name: string;
  code: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
}

export interface PolicyBody {
  insurerId: string;
  tpaId: string | null;
  memberId: string | null;
  sumInsuredMinor: number;
  validFrom: string;
  validTo: string;
  relationship: Relationship;
  primaryHolderName: string | null;
}

export interface PreauthBody {
  policyId: string;
  admissionId: string | null;
  diagnosis: string;
  plannedProcedure: string | null;
  requestedMinor: number;
}

export interface PreauthStatusBody {
  version: number;
  status: "SUBMITTED" | "QUERY" | "APPROVED" | "PARTIALLY_APPROVED" | "REJECTED";
  approvedMinor: number | null;
  payerReference: string | null;
  note: string | null;
}

export interface ClaimBody {
  billId: string;
  policyId: string;
  preauthId: string | null;
  claimedMinor: number;
}

export interface SettleBody {
  version: number;
  settledMinor: number;
  tdsMinor: number;
  disallowedMinor: number;
  disallowanceReason: string | null;
  settledOn: string;
  settlementReference: string | null;
}

export const insuranceApi = {
  listPayers: (query: PayersQuery) => apiRequest<Page<InsurancePayer>>("/insurance/payers", { query: { ...query } }),
  createPayer: (body: PayerBody, idempotencyKey?: string) => apiRequest<{ data: InsurancePayer }>("/insurance/payers", { method: "POST", body, idempotencyKey }).then(unwrap),
  updatePayer: (id: string, body: PayerBody & { version: number; isActive: boolean }) =>
    apiRequest<{ data: InsurancePayer }>(`/insurance/payers/${id}`, { method: "PATCH", body }).then(unwrap),

  listPolicies: (patientId: string) => apiRequest<PatientPolicies>("/insurance/policies", { query: { patientId } }),
  createPolicy: (body: PolicyBody & { patientId: string; policyNumber: string }, idempotencyKey?: string) =>
    apiRequest<{ data: InsurancePolicy }>("/insurance/policies", { method: "POST", body, idempotencyKey }).then(unwrap),
  updatePolicy: (id: string, body: PolicyBody & { version: number; isActive: boolean; policyNumber?: string }) =>
    apiRequest<{ data: InsurancePolicy }>(`/insurance/policies/${id}`, { method: "PATCH", body }).then(unwrap),

  listPreauths: (query: PreauthsQuery) => apiRequest<Page<InsurancePreauth>>("/insurance/preauths", { query: { ...query } }),
  getPreauth: (id: string) => apiRequest<{ data: InsurancePreauth }>(`/insurance/preauths/${id}`).then(unwrap),
  createPreauth: (body: PreauthBody, idempotencyKey?: string) => apiRequest<{ data: InsurancePreauth }>("/insurance/preauths", { method: "POST", body, idempotencyKey }).then(unwrap),
  preauthStatus: (id: string, body: PreauthStatusBody) => apiRequest<{ data: InsurancePreauth }>(`/insurance/preauths/${id}/status`, { method: "POST", body }).then(unwrap),
  requestEnhancement: (id: string, body: { requestedMinor: number; reason: string }, idempotencyKey?: string) =>
    apiRequest<{ data: InsurancePreauth }>(`/insurance/preauths/${id}/enhancements`, { method: "POST", body, idempotencyKey }).then(unwrap),
  decideEnhancement: (id: string, enhancementId: string, body: { approved: boolean; approvedMinor: number | null; note: string | null }) =>
    apiRequest<{ data: InsurancePreauth }>(`/insurance/preauths/${id}/enhancements/${enhancementId}/decision`, { method: "POST", body }).then(unwrap),

  listClaims: (query: ClaimsQuery) => apiRequest<Page<InsuranceClaim>>("/insurance/claims", { query: { ...query } }),
  getClaim: (id: string) => apiRequest<{ data: InsuranceClaim }>(`/insurance/claims/${id}`).then(unwrap),
  createClaim: (body: ClaimBody, idempotencyKey?: string) => apiRequest<{ data: InsuranceClaim }>("/insurance/claims", { method: "POST", body, idempotencyKey }).then(unwrap),
  claimStatus: (id: string, body: { version: number; status: "SUBMITTED" | "QUERY" | "REJECTED"; note: string | null }) =>
    apiRequest<{ data: InsuranceClaim }>(`/insurance/claims/${id}/status`, { method: "POST", body }).then(unwrap),
  settleClaim: (id: string, body: SettleBody) => apiRequest<{ data: InsuranceClaim }>(`/insurance/claims/${id}/settlement`, { method: "POST", body }).then(unwrap),

  // Opened by the browser in a new tab, so it is a URL rather than a request.
  documentFileUrl: (documentId: string) => apiUrl(`/insurance/documents/${documentId}/file`),

  // Pickers: a patient's final bills and admissions, read from billing and IPD.
  finalBills: (patientId: string) => apiRequest<Page<BillOption>>("/billing/bills", { query: { patientId, status: "FINAL", page: 1, pageSize: 50 } }),
  admissions: (patientId: string) => apiRequest<{ data: AdmissionOption[] }>("/ipd/admissions", { query: { patientId, page: 1, pageSize: 20 } }),
};
