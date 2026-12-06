import { apiRequest } from "@/shared/lib/api-client";
import type { AnaesthesiaType, OtNotes, OtSchedule, OtSurgery, OtTheatre, Priority } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;
const surgeryUrl = (id: string, path = "") => `/ot/surgeries/${id}${path}`;

export interface SurgeryBody {
  patientId: string;
  admissionId: string | null;
  theatreId: string;
  surgeonId: string;
  anaesthetistId: string | null;
  procedureName: string;
  anaesthesiaType: AnaesthesiaType | null;
  priority: Priority;
  plannedStart: string;
  plannedMinutes: number;
}

export interface TheatreBody {
  code: string;
  name: string;
  isActive: boolean;
}

export type StatusBody = { status: "IN_PROGRESS" | "COMPLETED"; version: number } | { status: "CANCELLED"; version: number; reason: string };

export const otApi = {
  theatres: (includeInactive = false) =>
    apiRequest<{ data: OtTheatre[] }>("/ot/theatres", { query: includeInactive ? { includeInactive: "true" } : {} }).then(unwrap),
  createTheatre: (body: TheatreBody, idempotencyKey?: string) => apiRequest<{ data: OtTheatre }>("/ot/theatres", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateTheatre: (id: string, body: Partial<TheatreBody> & { version: number }) => apiRequest<{ data: OtTheatre }>(`/ot/theatres/${id}`, { method: "PATCH", body }).then(unwrap),

  schedule: (date: string) => apiRequest<{ data: OtSchedule }>("/ot/schedule", { query: { date } }).then(unwrap),
  get: (id: string) => apiRequest<{ data: OtSurgery }>(surgeryUrl(id)).then(unwrap),
  book: (body: SurgeryBody, idempotencyKey?: string) => apiRequest<{ data: OtSurgery }>("/ot/surgeries", { method: "POST", body, idempotencyKey }).then(unwrap),
  checklist: (s: OtSurgery, item: string, done: boolean) =>
    apiRequest<{ data: OtSurgery }>(surgeryUrl(s.id, "/checklist"), { method: "POST", body: { version: s.version, item, done } }).then(unwrap),
  status: (id: string, body: StatusBody) => apiRequest<{ data: OtSurgery }>(surgeryUrl(id, "/status"), { method: "POST", body }).then(unwrap),
  notes: (id: string, body: OtNotes & { version: number }) => apiRequest<{ data: OtSurgery }>(surgeryUrl(id, "/notes"), { method: "PUT", body }).then(unwrap),
  addendum: (id: string, note: string, idempotencyKey?: string) =>
    apiRequest<{ data: OtSurgery }>(surgeryUrl(id, "/addenda"), { method: "POST", body: { note }, idempotencyKey }).then(unwrap),
};
