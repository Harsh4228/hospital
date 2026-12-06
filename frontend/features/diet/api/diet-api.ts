import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AdmissionDiet, DietMeal, DietOrder, DietServing, DietTexture, DietType, DietTypesQuery, KitchenList } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface DietTypeBody {
  name: string;
  description: string | null;
  dailyChargeMinor: number | null;
  serviceId: string | null;
}

export interface DietOrderBody {
  dietTypeId: string;
  texture: DietTexture;
  restrictions: string | null;
  meals: DietMeal[];
  startAt: string | null;
  endAt: string | null;
  notes: string | null;
}

export const dietApi = {
  listTypes: (query: DietTypesQuery) => apiRequest<Page<DietType>>("/diet/types", { query: { ...query } }),
  createType: (body: DietTypeBody, idempotencyKey?: string) => apiRequest<{ data: DietType }>("/diet/types", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateType: (id: string, body: DietTypeBody & { version: number; isActive: boolean }) =>
    apiRequest<{ data: DietType }>(`/diet/types/${id}`, { method: "PATCH", body }).then(unwrap),

  admissionDiet: (admissionId: string) => apiRequest<{ data: AdmissionDiet }>(`/diet/admissions/${admissionId}`).then(unwrap),
  createOrder: (admissionId: string, body: DietOrderBody, idempotencyKey?: string) =>
    apiRequest<{ data: DietOrder }>(`/diet/admissions/${admissionId}/orders`, { method: "POST", body, idempotencyKey }).then(unwrap),
  stopOrder: (id: string, version: number, reason: string) => apiRequest<{ data: DietOrder }>(`/diet/orders/${id}/stop`, { method: "POST", body: { version, reason } }).then(unwrap),

  kitchen: (date?: string) => apiRequest<{ data: KitchenList }>("/diet/kitchen", { query: date ? { date } : {} }).then(unwrap),
  markServed: (body: { orderId: string; meal: DietMeal; date: string }, idempotencyKey?: string) =>
    apiRequest<{ data: DietServing }>("/diet/kitchen/served", { method: "POST", body, idempotencyKey }).then(unwrap),
};
