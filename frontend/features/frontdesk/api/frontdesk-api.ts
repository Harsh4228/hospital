import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { BedAvailability, DoctorDay, FrontdeskSummary, PassesQuery, PassKind, PatientLocation, VisitorPass } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface PassBody {
  patientId: string;
  kind: PassKind;
  visitorName: string;
  relation: string | null;
  visitorPhone: string | null;
  validHours: number;
  note: string | null;
}

export const frontdeskApi = {
  summary: () => apiRequest<{ data: FrontdeskSummary }>("/frontdesk/summary").then(unwrap),
  beds: () => apiRequest<{ data: BedAvailability }>("/frontdesk/beds").then(unwrap),
  doctors: () => apiRequest<{ data: { date: string; doctors: DoctorDay[] } }>("/frontdesk/doctors").then(unwrap),
  patientLocation: (patientId: string) => apiRequest<{ data: PatientLocation }>("/frontdesk/patient-location", { query: { patientId } }).then(unwrap),

  listPasses: (query: PassesQuery) => apiRequest<Page<VisitorPass>>("/frontdesk/passes", { query: { ...query } }),
  getPass: (id: string) => apiRequest<{ data: VisitorPass }>(`/frontdesk/passes/${id}`).then(unwrap),
  issuePass: (body: PassBody, idempotencyKey?: string) => apiRequest<{ data: VisitorPass }>("/frontdesk/passes", { method: "POST", body, idempotencyKey }).then(unwrap),
  checkIn: (id: string, version: number) => apiRequest<{ data: VisitorPass }>(`/frontdesk/passes/${id}/check-in`, { method: "POST", body: { version } }).then(unwrap),
  checkOut: (id: string, version: number) => apiRequest<{ data: VisitorPass }>(`/frontdesk/passes/${id}/check-out`, { method: "POST", body: { version } }).then(unwrap),
  cancel: (id: string, version: number, reason: string) =>
    apiRequest<{ data: VisitorPass }>(`/frontdesk/passes/${id}/cancel`, { method: "POST", body: { version, reason } }).then(unwrap),
};
