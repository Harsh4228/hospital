import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { CaseSource, CasesQuery, MannerOfDeath, MortuaryCase, MortuaryChamber, ReceiverIdType } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface AdmitBody {
  patientId: string | null;
  unknownDescription: string | null;
  timeOfDeath: string;
  causeOfDeath: string | null;
  source: CaseSource;
  isMlc: boolean;
  policeStation: string | null;
  firNumber: string | null;
  emergencyCaseId: string | null;
  chamberId: string | null;
  postMortemRequested: boolean;
}

export interface UpdateCaseBody {
  causeOfDeath: string | null;
  isMlc: boolean;
  policeStation: string | null;
  firNumber: string | null;
  postMortemRequested: boolean;
  postMortemDone: boolean;
}

export interface CertificateBody {
  immediateCause: string;
  immediateInterval: string | null;
  antecedentCause: string | null;
  antecedentInterval: string | null;
  underlyingCause: string | null;
  underlyingInterval: string | null;
  otherConditions: string | null;
  mannerOfDeath: MannerOfDeath;
  certifyingDoctorName: string;
  certifyingDoctorRegNo: string | null;
}

export interface ReleaseBody {
  receiverName: string;
  receiverRelation: string;
  receiverIdType: ReceiverIdType;
  receiverIdNumber: string;
  receiverPhone: string;
  witnessName: string;
  releasedAt: string;
  policeNocReference: string | null;
  note: string | null;
}

export const mortuaryApi = {
  board: () => apiRequest<{ data: MortuaryChamber[] }>("/mortuary/chambers").then(unwrap),
  createChamber: (body: { code: string; note: string | null }, idempotencyKey?: string) =>
    apiRequest<{ data: MortuaryChamber }>("/mortuary/chambers", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateChamber: (id: string, body: { version: number; code: string; maintenance: boolean; note: string | null }) =>
    apiRequest<{ data: MortuaryChamber }>(`/mortuary/chambers/${id}`, { method: "PATCH", body }).then(unwrap),

  listCases: (query: CasesQuery) => apiRequest<Page<MortuaryCase>>("/mortuary/cases", { query: { ...query } }),
  getCase: (id: string) => apiRequest<{ data: MortuaryCase }>(`/mortuary/cases/${id}`).then(unwrap),
  admit: (body: AdmitBody, idempotencyKey?: string) => apiRequest<{ data: MortuaryCase }>("/mortuary/cases", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateCase: (id: string, version: number, body: UpdateCaseBody) =>
    apiRequest<{ data: MortuaryCase }>(`/mortuary/cases/${id}`, { method: "PATCH", body: { version, ...body } }).then(unwrap),
  moveChamber: (id: string, version: number, chamberId: string) =>
    apiRequest<{ data: MortuaryCase }>(`/mortuary/cases/${id}/chamber`, { method: "POST", body: { version, chamberId } }).then(unwrap),
  saveCertificate: (id: string, version: number, body: CertificateBody) =>
    apiRequest<{ data: MortuaryCase }>(`/mortuary/cases/${id}/certificate`, { method: "PUT", body: { version, ...body } }).then(unwrap),
  release: (id: string, version: number, body: ReleaseBody) =>
    apiRequest<{ data: MortuaryCase }>(`/mortuary/cases/${id}/release`, { method: "POST", body: { version, ...body } }).then(unwrap),
};
