import { apiRequest, apiUrl, type Page } from "@/shared/lib/api-client";
import type { Consent, DocumentKind, Patient, PatientDocument, PatientSummary, TimelineEvent, Vitals } from "../types";
import type { ConsentBody } from "../schemas/consent-schemas";
import type { MedicalHistoryValues, PatientDetailsValues, VitalsValues } from "../schemas/patient-schemas";

const unwrap = <T,>(res: { data: T }) => res.data;

export const patientsApi = {
  search: (query: { page: number; pageSize: number; search?: string; sort?: string }) => apiRequest<Page<PatientSummary>>("/patients", { query }),
  register: (body: PatientDetailsValues & { confirmNotDuplicate?: boolean }, idempotencyKey?: string) =>
    apiRequest<{ data: Patient }>("/patients", { method: "POST", body, idempotencyKey }).then(unwrap),
  get: (id: string) => apiRequest<{ data: Patient }>(`/patients/${id}`).then(unwrap),
  update: (id: string, body: Partial<PatientDetailsValues> & { version: number }) =>
    apiRequest<{ data: Patient }>(`/patients/${id}`, { method: "PATCH", body }).then(unwrap),
  updateMedicalHistory: (id: string, body: MedicalHistoryValues & { version: number }) =>
    apiRequest<{ data: Patient }>(`/patients/${id}/medical-history`, { method: "PUT", body }).then(unwrap),
  timeline: (id: string) => apiRequest<{ data: TimelineEvent[] }>(`/patients/${id}/timeline`).then(unwrap),

  listVitals: (id: string, query: { page: number; pageSize: number }) => apiRequest<Page<Vitals>>(`/patients/${id}/vitals`, { query }),
  recordVitals: (id: string, body: VitalsValues, idempotencyKey?: string) =>
    apiRequest<{ data: Vitals }>(`/patients/${id}/vitals`, { method: "POST", body, idempotencyKey }).then(unwrap),
  markVitalsEnteredInError: (id: string, vitalsId: string) =>
    apiRequest<void>(`/patients/${id}/vitals/${vitalsId}/entered-in-error`, { method: "POST" }),

  listDocuments: (id: string) => apiRequest<{ data: PatientDocument[] }>(`/patients/${id}/documents`).then(unwrap),
  uploadDocument: (id: string, input: { kind: DocumentKind; title: string; file: File }, idempotencyKey?: string) => {
    const form = new FormData();
    form.set("kind", input.kind);
    form.set("title", input.title);
    form.set("file", input.file);
    return apiRequest<{ data: PatientDocument }>(`/patients/${id}/documents`, { method: "POST", body: form, idempotencyKey }).then(unwrap);
  },
  removeDocument: (id: string, documentId: string) => apiRequest<void>(`/patients/${id}/documents/${documentId}`, { method: "DELETE" }),
  // Opened by the browser in a new tab, so it is a URL rather than a request.
  documentFileUrl: (id: string, documentId: string) => apiUrl(`/patients/${id}/documents/${documentId}/file`),

  listConsents: (id: string) => apiRequest<{ data: Consent[] }>(`/patients/${id}/consents`).then(unwrap),
  recordConsent: (id: string, body: ConsentBody, idempotencyKey?: string) =>
    apiRequest<{ data: Consent }>(`/patients/${id}/consents`, { method: "POST", body, idempotencyKey }).then(unwrap),
  withdrawConsent: (id: string, consentId: string, body: { reason: string; version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: Consent }>(`/patients/${id}/consents/${consentId}/withdraw`, { method: "POST", body, idempotencyKey }).then(unwrap),
  consentSignatureUrl: (id: string, consentId: string) => apiUrl(`/patients/${id}/consents/${consentId}/signature`),
};
