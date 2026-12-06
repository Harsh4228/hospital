import { z } from "zod";
import type { CapaBody, ChecklistBody, IncidentBody, IndicatorBody, ValueBody } from "../api/quality-api";
import { INCIDENT_TYPES, SEVERITIES } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const wholeNumber = (message = "Enter a whole number") =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, message)
    .transform(Number);

// ---- Incident report ---------------------------------------------------------------------------

export const incidentSchema = z.object({
  type: z.enum(INCIDENT_TYPES, { error: "Choose the type" }),
  severity: z.enum(SEVERITIES, { error: "Choose the harm" }),
  // datetime-local value, local time
  occurredAt: z.string().min(1, "Enter when it happened"),
  location: z.string().trim().min(2, "Say where it happened").max(120),
  description: z.string().trim().min(10, "Describe what happened (at least 10 characters)").max(4000),
  anonymous: z.boolean(),
});

export type IncidentFormInput = z.input<typeof incidentSchema>;
export type IncidentFormValues = z.output<typeof incidentSchema>;
export const incidentToBody = (v: IncidentFormValues, patientId: string | null): IncidentBody => ({
  ...v,
  occurredAt: new Date(v.occurredAt).toISOString(),
  patientId,
});

// ---- CAPA --------------------------------------------------------------------------------------

export const capaSchema = z.object({
  action: z.string().trim().min(3, "Describe the action").max(500),
  owner: z.string().trim().min(2, "Name who will do it").max(120),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the due date"),
});
export type CapaFormValues = z.output<typeof capaSchema>;
export const capaToBody = (v: CapaFormValues): CapaBody => v;

// ---- Indicator ---------------------------------------------------------------------------------

export const indicatorSchema = z.object({
  code: z.string().trim().min(1, "Give a short code").max(20).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(3, "Name the indicator").max(160),
  numeratorDefinition: z.string().trim().min(3, "Define the numerator").max(500),
  denominatorDefinition: z.string().trim().min(3, "Define the denominator").max(500),
  multiplier: wholeNumber().refine((n) => n >= 1, "At least 1"),
  unit: z.string().trim().min(1, "Give the unit, e.g. %").max(40),
  target: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a number, e.g. 90 or 2.5")
    .transform(Number),
  direction: z.enum(["HIGHER_BETTER", "LOWER_BETTER"]),
});
export type IndicatorFormInput = z.input<typeof indicatorSchema>;
export type IndicatorFormValues = z.output<typeof indicatorSchema>;
export const indicatorToBody = (v: IndicatorFormValues): IndicatorBody => v;

// ---- Monthly value -----------------------------------------------------------------------------

export const valueSchema = z
  .object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month"),
    numerator: wholeNumber(),
    denominator: wholeNumber(),
    note: optional(500),
  })
  .refine((v) => v.denominator > 0 || v.numerator === 0, { path: ["denominator"], message: "The denominator cannot be 0 when the numerator is not" });
export type ValueFormInput = z.input<typeof valueSchema>;
export type ValueFormValues = z.output<typeof valueSchema>;
export const valueToBody = (v: ValueFormValues, version?: number): ValueBody => ({ ...v, ...(version !== undefined ? { version } : {}) });

// ---- Checklist ---------------------------------------------------------------------------------

export const checklistSchema = z.object({
  name: z.string().trim().min(3, "Name the checklist").max(120),
  description: optional(500),
  // One item per line.
  items: z
    .string()
    .transform((v) =>
      v
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .refine((list) => list.length >= 1, "Add at least one item, one per line")
    .refine((list) => list.every((l) => l.length >= 3 && l.length <= 300), "Each item is 3 to 300 characters"),
});
export type ChecklistFormInput = z.input<typeof checklistSchema>;
export type ChecklistFormValues = z.output<typeof checklistSchema>;
export const checklistToBody = (v: ChecklistFormValues): ChecklistBody => v;
