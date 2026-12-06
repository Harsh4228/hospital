import { z } from "zod";
import type { DialysisBody, PlanBody, PregnancyBody, SessionBody, VisitBody } from "../api/specialty-api";
import { ACCESS_TYPES, RISK_FLAGS } from "../types";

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

const wholeNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number")
    .transform(Number)
    .refine((n) => n >= min && n <= max, `Enter ${min} to ${max}`);

const optionalWhole = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= min && Number(v) <= max), `Enter ${min} to ${max}`)
    .transform((v) => (v === "" ? null : Number(v)));

const optionalDecimal = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+(\.\d)?$/.test(v) && Number(v) >= min && Number(v) <= max), `Enter ${min} to ${max}, e.g. 62.5`)
    .transform((v) => (v === "" ? null : Number(v)));

const bothOrNeither = (a: number | null, b: number | null) => (a === null) === (b === null);
const bpMessage = "Enter both numbers of the blood pressure";

// EDD by Naegele's rule (LMP + 280 days), shown as the default in the form.
export function eddFromLmp(lmp: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lmp)) return "";
  return new Date(new Date(`${lmp}T00:00:00Z`).getTime() + 280 * 86_400_000).toISOString().slice(0, 10);
}

// Same rule as the API: 140/90 or above on either number.
export const isHighBp = (systolic: number | null, diastolic: number | null) => (systolic !== null && systolic >= 140) || (diastolic !== null && diastolic >= 90);

// ---- Pregnancy ---------------------------------------------------------------------------------

export const pregnancySchema = z
  .object({
    lmp: day,
    edd: optionalDay,
    gravida: wholeNumber(1, 20),
    para: wholeNumber(0, 20),
    living: wholeNumber(0, 20),
    abortions: wholeNumber(0, 20),
    riskFlags: z.array(z.enum(RISK_FLAGS)),
    note: optional(500),
  })
  .refine((v) => v.para + v.abortions <= v.gravida - 1, { path: ["para"], message: "Para plus abortions cannot be more than gravida less this pregnancy" })
  .refine((v) => !v.edd || v.edd > v.lmp, { path: ["edd"], message: "The EDD must be after the LMP" });

export type PregnancyFormInput = z.input<typeof pregnancySchema>;
export type PregnancyFormValues = z.output<typeof pregnancySchema>;
export const pregnancyToBody = (v: PregnancyFormValues, patientId: string): PregnancyBody => ({ patientId, ...v });

export const endPregnancySchema = z.object({
  status: z.enum(["DELIVERED", "CLOSED"], { error: "Choose the outcome" }),
  endedOn: optionalDay,
  outcomeNote: optional(500),
});

// ---- ANC visit ---------------------------------------------------------------------------------

export const visitSchema = z
  .object({
    visitDate: day,
    bpSystolic: optionalWhole(50, 300),
    bpDiastolic: optionalWhole(30, 200),
    weightKg: optionalDecimal(20, 250),
    fundalHeightCm: optionalWhole(5, 60),
    fetalHeartRate: optionalWhole(50, 250),
    presentation: z.string().transform((v) => v || null),
    oedema: z.string().transform((v) => v || null),
    note: optional(1000),
  })
  .refine((v) => bothOrNeither(v.bpSystolic, v.bpDiastolic), { path: ["bpDiastolic"], message: bpMessage });

export type VisitFormInput = z.input<typeof visitSchema>;
export type VisitFormValues = z.output<typeof visitSchema>;
export const visitToBody = (v: VisitFormValues): VisitBody => v;

// ---- Dialysis ----------------------------------------------------------------------------------

export const dialysisSchema = z
  .object({
    sessionDate: day,
    machine: optional(60),
    accessType: z.enum(ACCESS_TYPES, { error: "Choose the access" }),
    preWeightKg: optionalDecimal(10, 250).refine((v) => v !== null, "Enter the weight before"),
    postWeightKg: optionalDecimal(10, 250),
    preBpSystolic: optionalWhole(50, 300),
    preBpDiastolic: optionalWhole(30, 200),
    postBpSystolic: optionalWhole(50, 300),
    postBpDiastolic: optionalWhole(30, 200),
    ufGoalMl: optionalWhole(0, 10000),
    ufRemovedMl: optionalWhole(0, 10000),
    durationMinutes: optionalWhole(1, 720),
    heparinUnits: optionalWhole(0, 50000),
    complications: optional(500),
    note: optional(1000),
  })
  .refine((v) => bothOrNeither(v.preBpSystolic, v.preBpDiastolic), { path: ["preBpDiastolic"], message: bpMessage })
  .refine((v) => bothOrNeither(v.postBpSystolic, v.postBpDiastolic), { path: ["postBpDiastolic"], message: bpMessage });

export type DialysisFormInput = z.input<typeof dialysisSchema>;
export type DialysisFormValues = z.output<typeof dialysisSchema>;
export const dialysisToBody = (v: DialysisFormValues, patientId: string): DialysisBody => ({ patientId, ...v, preWeightKg: v.preWeightKg! });

// Pre minus post weight, to 0.1 kg.
export const weightLoss = (pre: number | null, post: number | null) => (pre === null || post === null ? null : Math.round((pre - post) * 10) / 10);

// ---- Physiotherapy -----------------------------------------------------------------------------

export const planSchema = z.object({
  startDate: day,
  diagnosis: z.string().trim().min(2, "Enter the diagnosis").max(300),
  goals: z.string().trim().min(2, "Enter the goals").max(1000),
  frequency: z.string().trim().min(2, "Enter how often").max(60),
  plannedSessions: wholeNumber(1, 200),
  note: optional(500),
});

export type PlanFormInput = z.input<typeof planSchema>;
export type PlanFormValues = z.output<typeof planSchema>;
export const planToBody = (v: PlanFormValues, patientId: string): PlanBody => ({ patientId, ...v });

export const sessionSchema = z.object({
  sessionDate: day,
  modalities: z.string().trim().min(2, "Enter the modalities used").max(500),
  exercises: optional(1000),
  painBefore: optionalWhole(0, 10),
  painAfter: optionalWhole(0, 10),
  note: optional(1000),
});

export type SessionFormInput = z.input<typeof sessionSchema>;
export type SessionFormValues = z.output<typeof sessionSchema>;
export const sessionToBody = (v: SessionFormValues): SessionBody => v;

// ---- Entered in error --------------------------------------------------------------------------

export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
