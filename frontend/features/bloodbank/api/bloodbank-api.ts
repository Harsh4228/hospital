import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { BloodComponent, BloodDonation, BloodDonor, BloodGroup, BloodRequest, BloodStock, BloodUnit, DonorsQuery, ReactionSeverity, RequestsQuery, UnitsQuery, Urgency } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface DonorBody {
  fullName: string;
  phone: string;
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  bloodGroup: BloodGroup;
  dateOfBirth: string;
  lastDonationAt: string | null;
}

export interface DonationBody {
  donorId: string;
  kind: "WHOLE_BLOOD" | "APHERESIS";
  volumeMl: number;
  hemoglobinGdl: number | null;
  weightKg: number | null;
  components: { component: BloodComponent; volumeMl: number }[];
  note: string | null;
}

export interface RequestBody {
  patientId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  units: number;
  urgency: Urgency;
  indication: string | null;
  requiredBy: string | null;
}

export interface CrossmatchBody {
  unitId: string;
  result: "COMPATIBLE" | "INCOMPATIBLE";
  note: string | null;
}

export interface ReactionBody {
  unitId: string;
  reaction: string;
  severity: ReactionSeverity;
  occurredAt: string;
  note: string | null;
}

export const bloodbankApi = {
  stock: () => apiRequest<{ data: BloodStock }>("/bloodbank/stock").then(unwrap),

  listDonors: (query: DonorsQuery) => apiRequest<Page<BloodDonor>>("/bloodbank/donors", { query: { ...query } }),
  registerDonor: (body: DonorBody, idempotencyKey?: string) => apiRequest<{ data: BloodDonor }>("/bloodbank/donors", { method: "POST", body, idempotencyKey }).then(unwrap),

  recordDonation: (body: DonationBody, idempotencyKey?: string) =>
    apiRequest<{ data: BloodDonation }>("/bloodbank/donations", { method: "POST", body, idempotencyKey }).then(unwrap),
  listDonations: (query: { page: number; pageSize: number; screeningStatus?: "PENDING" | "NON_REACTIVE" | "REACTIVE" }) =>
    apiRequest<Page<BloodDonation>>("/bloodbank/donations", { query: { ...query } }),
  screenDonation: (id: string, version: number, status: "NON_REACTIVE" | "REACTIVE", note: string | null) =>
    apiRequest<{ data: BloodDonation }>(`/bloodbank/donations/${id}/screening`, { method: "POST", body: { version, status, note } }).then(unwrap),

  listUnits: (query: UnitsQuery) => apiRequest<Page<BloodUnit>>("/bloodbank/units", { query: { ...query } }),
  discardUnit: (id: string, version: number, reason: string) =>
    apiRequest<{ data: BloodUnit }>(`/bloodbank/units/${id}/discard`, { method: "POST", body: { version, reason } }).then(unwrap),

  listRequests: (query: RequestsQuery) => apiRequest<Page<BloodRequest>>("/bloodbank/requests", { query: { ...query } }),
  getRequest: (id: string) => apiRequest<{ data: BloodRequest }>(`/bloodbank/requests/${id}`).then(unwrap),
  createRequest: (body: RequestBody, idempotencyKey?: string) =>
    apiRequest<{ data: BloodRequest }>("/bloodbank/requests", { method: "POST", body, idempotencyKey }).then(unwrap),
  cancelRequest: (id: string, version: number, reason: string) =>
    apiRequest<{ data: BloodRequest }>(`/bloodbank/requests/${id}/cancel`, { method: "POST", body: { version, reason } }).then(unwrap),
  crossmatch: (id: string, body: CrossmatchBody, idempotencyKey?: string) =>
    apiRequest<{ data: BloodRequest }>(`/bloodbank/requests/${id}/crossmatches`, { method: "POST", body, idempotencyKey }).then(unwrap),
  issue: (id: string, version: number, unitId: string) =>
    apiRequest<{ data: BloodRequest }>(`/bloodbank/requests/${id}/issue`, { method: "POST", body: { version, unitId } }).then(unwrap),
  recordReaction: (id: string, body: ReactionBody, idempotencyKey?: string) =>
    apiRequest<{ data: BloodRequest }>(`/bloodbank/requests/${id}/reactions`, { method: "POST", body, idempotencyKey }).then(unwrap),
};
