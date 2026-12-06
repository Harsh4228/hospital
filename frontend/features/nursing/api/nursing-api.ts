import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { IoChart, IoEntry, IoKind, IoRoute, NursingHandover, NursingShift, PendingHandover, StaffRef, WardHandoverList } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface HandoverBody {
  receivedById: string;
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  shift?: NursingShift;
  shiftDate?: string;
}

export interface IoEntryBody {
  recordedAt: string;
  kind: IoKind;
  route: IoRoute;
  volumeMl: number;
  note: string | null;
}

export const nursingApi = {
  wardHandovers: (wardId?: string) => apiRequest<{ data: WardHandoverList }>("/nursing/handovers/ward", { query: { wardId } }).then(unwrap),
  receivers: () => apiRequest<{ data: StaffRef[] }>("/nursing/handovers/receivers").then(unwrap),
  pendingForMe: () => apiRequest<{ data: PendingHandover[] }>("/nursing/handovers/mine").then(unwrap),
  listHandovers: (admissionId: string, query: { page: number; pageSize: number }) =>
    apiRequest<Page<NursingHandover>>(`/nursing/admissions/${admissionId}/handovers`, { query: { ...query } }),
  createHandover: (admissionId: string, body: HandoverBody, idempotencyKey?: string) =>
    apiRequest<{ data: NursingHandover }>(`/nursing/admissions/${admissionId}/handovers`, { method: "POST", body, idempotencyKey }).then(unwrap),
  updateHandover: (handover: NursingHandover, body: Partial<HandoverBody>) =>
    apiRequest<{ data: NursingHandover }>(`/nursing/handovers/${handover.id}`, { method: "PATCH", body: { ...body, version: handover.version } }).then(unwrap),
  acknowledge: (handover: NursingHandover) =>
    apiRequest<{ data: NursingHandover }>(`/nursing/handovers/${handover.id}/acknowledge`, { method: "POST", body: { version: handover.version } }).then(unwrap),

  ioChart: (admissionId: string, date?: string) => apiRequest<{ data: IoChart }>(`/nursing/admissions/${admissionId}/intake-output`, { query: { date } }).then(unwrap),
  addIoEntry: (admissionId: string, body: IoEntryBody, idempotencyKey?: string) =>
    apiRequest<{ data: IoEntry }>(`/nursing/admissions/${admissionId}/intake-output`, { method: "POST", body, idempotencyKey }).then(unwrap),
  markIoError: (admissionId: string, entry: IoEntry, reason: string) =>
    apiRequest<{ data: IoEntry }>(`/nursing/admissions/${admissionId}/intake-output/${entry.id}/entered-in-error`, {
      method: "POST",
      body: { version: entry.version, reason },
    }).then(unwrap),
};
