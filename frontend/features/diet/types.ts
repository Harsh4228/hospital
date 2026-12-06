// Diet API response types, written to match backend/openapi.yaml (Diet schemas).

export const DIET_MEALS = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"] as const;
export type DietMeal = (typeof DIET_MEALS)[number];
export const DIET_TEXTURES = ["NORMAL", "SOFT", "MINCED", "PUREED", "LIQUID"] as const;
export type DietTexture = (typeof DIET_TEXTURES)[number];

export const MEAL_LABELS: Record<DietMeal, string> = { BREAKFAST: "Breakfast", LUNCH: "Lunch", SNACKS: "Snacks", DINNER: "Dinner" };
export const TEXTURE_LABELS: Record<DietTexture, string> = { NORMAL: "Normal", SOFT: "Soft", MINCED: "Minced", PUREED: "Pureed", LIQUID: "Liquid" };

export interface DietType {
  id: string;
  name: string;
  description: string | null;
  dailyChargeMinor: number | null;
  serviceId: string | null;
  isActive: boolean;
  version: number;
}

export interface DietOrder {
  id: string;
  admissionId: string;
  patientId: string;
  dietType: { id: string; name: string };
  texture: DietTexture;
  restrictions: string | null;
  meals: DietMeal[];
  startAt: string;
  endAt: string | null;
  notes: string | null;
  status: "ACTIVE" | "SUPERSEDED" | "STOPPED";
  inForce: boolean;
  orderedBy: { id: string; name: string | null };
  endedAt: string | null;
  endReason: string | null;
  createdAt: string;
  version: number;
}

export interface AdmissionDiet {
  admission: { id: string; admissionNumber: string; patientId: string; status: "ADMITTED" | "DISCHARGED"; wardName: string; bedCode: string };
  allergies: string[];
  orders: DietOrder[];
}

export interface DietServing {
  orderId: string;
  admissionId: string;
  meal: DietMeal;
  date: string;
  servedAt: string;
  servedByName: string | null;
}

export interface KitchenEntry {
  orderId: string;
  admissionId: string;
  admissionNumber: string;
  patientId: string;
  patientName: string;
  mrn: string;
  wardName: string;
  bedCode: string;
  dietType: { id: string; name: string };
  texture: DietTexture;
  restrictions: string | null;
  notes: string | null;
  allergies: string[];
  meals: { meal: DietMeal; servedAt: string | null; servedByName: string | null }[];
}

export interface KitchenList {
  date: string;
  entries: KitchenEntry[];
  counts: { meal: DietMeal; wardName: string; dietTypeId: string; dietTypeName: string; count: number }[];
}

export interface DietTypesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  includeInactive?: "true";
}
