import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { UpdateOpdVisitBody } from "../schemas/opd-schemas";
import type { OpdVisit, OpdVisitsQuery, OpdVisitSummary } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const opdApi = {
  list: (query: OpdVisitsQuery) =>
    apiRequest<Page<OpdVisitSummary>>("/opd/visits", { query: { ...query } }),

  start: (appointmentId: string, idempotencyKey?: string) =>
    apiRequest<{ data: OpdVisit }>("/opd/visits", {
      method: "POST",
      body: { appointmentId },
      idempotencyKey,
    }).then(unwrap),

  get: (id: string) =>
    apiRequest<{ data: OpdVisit }>(`/opd/visits/${id}`).then(unwrap),

  save: (id: string, body: UpdateOpdVisitBody) =>
    apiRequest<{ data: OpdVisit }>(`/opd/visits/${id}`, {
      method: "PATCH",
      body,
    }).then(unwrap),

  complete: (id: string, version: number, idempotencyKey?: string) =>
    apiRequest<{ data: OpdVisit }>(`/opd/visits/${id}/complete`, {
      method: "POST",
      body: { version },
      idempotencyKey,
    }).then(unwrap),

  makeBill: (id: string, version: number, idempotencyKey?: string) =>
    apiRequest<{ data: { billId: string } }>(`/opd/visits/${id}/bill`, {
      method: "POST",
      body: { version },
      idempotencyKey,
    }).then(unwrap),
};

