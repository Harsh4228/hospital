import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { Modality, Priority, RadiologyOrder, RadiologyOrderSummary, RadiologyOrdersQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface CreateRadiologyOrderBody {
  patientId: string;
  source: "WALK_IN" | "IPD";
  serviceId: string;
  modality?: Modality;
  bodyPart: string | null;
  priority: Priority;
  clinicalNotes: string | null;
  orderingDoctorId: string | null;
}

type One = { data: RadiologyOrder };
const post = (id: string, action: string, body: unknown) => apiRequest<One>(`/radiology/orders/${id}/${action}`, { method: "POST", body }).then(unwrap);

export const radiologyApi = {
  listOrders: (query: RadiologyOrdersQuery) => apiRequest<Page<RadiologyOrderSummary>>("/radiology/orders", { query: { ...query } }),
  getOrder: (id: string) => apiRequest<One>(`/radiology/orders/${id}`).then(unwrap),
  createOrder: (body: CreateRadiologyOrderBody, idempotencyKey?: string) => apiRequest<One>("/radiology/orders", { method: "POST", body, idempotencyKey }).then(unwrap),
  schedule: (id: string, body: { version: number; scheduledAt: string; room: string | null }) => post(id, "schedule", body),
  perform: (id: string, body: { version: number; note: string | null }) => post(id, "perform", body),
  cancel: (id: string, body: { version: number; reason: string }) => post(id, "cancel", body),
  saveReport: (id: string, body: { version: number; findings: string; impression: string }) => post(id, "report", body),
  verify: (id: string, body: { version: number }) => post(id, "verify", body),
  addAddendum: (id: string, body: { version: number; text: string; reason: string | null }) => post(id, "addenda", body),
};
