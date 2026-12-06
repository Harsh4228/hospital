import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { DietOrderBody, DietTypeBody } from "../api/diet-api";
import { DIET_MEALS, DIET_TEXTURES } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

// Rupees typed by staff, sent as paise. Blank means the diet is not charged.
const optionalMoney = z
  .string()
  .trim()
  .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 150 or 150.50")
  .transform((v) => (v === "" ? null : parseMoneyToMinor(v)));

export const dietTypeSchema = z.object({
  name: z.string().trim().min(2, "Enter the diet name").max(80),
  description: optional(300),
  dailyCharge: optionalMoney,
  isActive: z.boolean(),
});

export type DietTypeFormInput = z.input<typeof dietTypeSchema>;
export type DietTypeFormValues = z.output<typeof dietTypeSchema>;

export function dietTypeToBody(v: DietTypeFormValues, serviceId: string | null = null): DietTypeBody & { isActive: boolean } {
  return { name: v.name, description: v.description, dailyChargeMinor: v.dailyCharge, serviceId, isActive: v.isActive };
}

// datetime-local values ("2026-12-06T08:00") are the user's local time.
const optionalLocalTime = z
  .string()
  .refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Enter the date and time")
  .transform((v) => (v ? new Date(v).toISOString() : null));

export const dietOrderSchema = z
  .object({
    dietTypeId: z.string().min(1, "Choose the diet"),
    texture: z.enum(DIET_TEXTURES),
    restrictions: optional(500),
    meals: z.array(z.enum(DIET_MEALS)),
    startAt: optionalLocalTime,
    endAt: optionalLocalTime,
    notes: optional(500),
  })
  .refine((v) => !v.endAt || !v.startAt || v.endAt > v.startAt, { path: ["endAt"], message: "The end must be after the start" });

export type DietOrderFormInput = z.input<typeof dietOrderSchema>;
export type DietOrderFormValues = z.output<typeof dietOrderSchema>;

export function dietOrderToBody(v: DietOrderFormValues): DietOrderBody {
  return { dietTypeId: v.dietTypeId, texture: v.texture, restrictions: v.restrictions, meals: DIET_MEALS.filter((m) => v.meals.includes(m)), startAt: v.startAt, endAt: v.endAt, notes: v.notes };
}

export const stopReasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
