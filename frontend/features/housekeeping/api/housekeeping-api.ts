import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { CleaningType, HousekeepingBoard, HousekeepingChecklist, HousekeepingRequest, Priority, RequestsQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface CreateRequestBody {
  bedId: string | null;
  area: string | null;
  cleaningType: CleaningType;
  priority: Priority;
  note: string | null;
}

export interface DoneBody {
  version: number;
  checked: string[];
  note: string | null;
}

const post = <T,>(path: string, body: object) => apiRequest<{ data: T }>(path, { method: "POST", body }).then(unwrap);

export const housekeepingApi = {
  board: () => apiRequest<{ data: HousekeepingBoard }>("/housekeeping/board").then(unwrap),
  listRequests: (query: RequestsQuery) => apiRequest<Page<HousekeepingRequest>>("/housekeeping/requests", { query: { ...query } }),
  createRequest: (body: CreateRequestBody, idempotencyKey?: string) =>
    apiRequest<{ data: HousekeepingRequest }>("/housekeeping/requests", { method: "POST", body, idempotencyKey }).then(unwrap),
  assign: (id: string, version: number, staffId: string) => post<HousekeepingRequest>(`/housekeeping/requests/${id}/assign`, { version, staffId }),
  start: (id: string, version: number) => post<HousekeepingRequest>(`/housekeeping/requests/${id}/start`, { version }),
  done: (id: string, body: DoneBody) => post<HousekeepingRequest>(`/housekeeping/requests/${id}/done`, body),
  verify: (id: string, version: number) => post<HousekeepingRequest & { bedFreed: boolean }>(`/housekeeping/requests/${id}/verify`, { version }),
  cancel: (id: string, version: number, reason: string) => post<HousekeepingRequest>(`/housekeeping/requests/${id}/cancel`, { version, reason }),
  listChecklists: () => apiRequest<{ data: HousekeepingChecklist[] }>("/housekeeping/checklists").then(unwrap),
  setChecklist: (type: CleaningType, items: string[], version: number | null) =>
    apiRequest<{ data: HousekeepingChecklist }>(`/housekeeping/checklists/${type}`, { method: "PUT", body: version === null ? { items } : { items, version } }).then(unwrap),
};
