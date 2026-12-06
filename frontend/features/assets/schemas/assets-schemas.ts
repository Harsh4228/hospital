import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { AssetBody, CalibrationBody, ResolveBody, ScheduleBody, VisitBody } from "../api/assets-api";
import { CATEGORIES } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");
const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);

// Rupees as typed ("1250" or "1250.50") to paise; blank is 0.
const rupees = z
  .string()
  .trim()
  .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 1250.50")
  .transform((v) => (v === "" ? 0 : parseMoneyToMinor(v)!));

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number")
    .transform(Number)
    .refine((n) => n >= min && n <= max, message);

export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });

// ---- Asset -------------------------------------------------------------------------------------

export const assetSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the asset name").max(160),
    category: z.enum(CATEGORIES, { error: "Choose the category" }),
    make: optional(120),
    model: optional(120),
    serialNumber: optional(120),
    departmentId: z.string().transform((v) => v || null),
    location: optional(160),
    supplier: optional(160),
    purchaseDate: optionalDay,
    cost: rupees,
    salvage: rupees,
    usefulLifeYears: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 50), "Enter 1 to 50 years")
      .transform((v) => (v === "" ? null : Number(v))),
    warrantyEndsOn: optionalDay,
    amcEndsOn: optionalDay,
  })
  .refine((v) => v.salvage <= v.cost, { path: ["salvage"], message: "The salvage value cannot be more than the cost" });

export type AssetFormInput = z.input<typeof assetSchema>;
export type AssetFormValues = z.output<typeof assetSchema>;
export const assetToBody = ({ cost, salvage, ...v }: AssetFormValues): AssetBody => ({ ...v, costPaise: cost, salvagePaise: salvage });

// ---- PM ----------------------------------------------------------------------------------------

export const scheduleSchema = z.object({
  title: z.string().trim().min(2, "Enter what the maintenance is").max(160),
  frequencyDays: wholeNumber(1, 3650, "Enter 1 to 3650 days"),
  nextDueOn: day,
  // One check per line.
  checklist: z.string().transform((v) =>
    v
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  ),
});

export type ScheduleFormInput = z.input<typeof scheduleSchema>;
export type ScheduleFormValues = z.output<typeof scheduleSchema>;
export const scheduleToBody = (v: ScheduleFormValues): ScheduleBody => v;

export const visitSchema = z.object({
  doneOn: day,
  results: z.array(z.object({ item: z.string(), ok: z.boolean() })),
  vendor: optional(160),
  cost: rupees,
  notes: optional(500),
});

export type VisitFormInput = z.input<typeof visitSchema>;
export type VisitFormValues = z.output<typeof visitSchema>;
export const visitToBody = ({ cost, ...v }: VisitFormValues, version: number): VisitBody => ({ version, ...v, costPaise: cost });

// ---- Breakdowns --------------------------------------------------------------------------------

export const reportSchema = z.object({
  assetId: z.string().min(1, "Choose the asset"),
  description: z.string().trim().min(3, "Describe the fault").max(500),
});

export const assignSchema = z.object({ assignedTo: z.string().trim().min(2, "Enter who will fix it").max(160) });

export const resolveSchema = z.object({
  resolution: z.string().trim().min(3, "Say what was done").max(500),
  vendor: optional(160),
  cost: rupees,
});

export type ResolveFormInput = z.input<typeof resolveSchema>;
export type ResolveFormValues = z.output<typeof resolveSchema>;
export const resolveToBody = ({ cost, ...v }: ResolveFormValues, version: number): ResolveBody => ({ version, ...v, costPaise: cost });

// ---- Calibration -------------------------------------------------------------------------------

export const calibrationSchema = z
  .object({
    calibratedOn: day,
    dueOn: day,
    agency: optional(160),
    certificateNumber: optional(80),
    result: z.enum(["PASS", "FAIL"], { error: "Choose the result" }),
    notes: optional(500),
  })
  .refine((v) => v.dueOn > v.calibratedOn, { path: ["dueOn"], message: "The next calibration must be due after this one" });

export type CalibrationFormInput = z.input<typeof calibrationSchema>;
export type CalibrationFormValues = z.output<typeof calibrationSchema>;
export const calibrationToBody = (v: CalibrationFormValues): CalibrationBody => v;
