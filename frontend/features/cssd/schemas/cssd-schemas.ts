import { z } from "zod";
import type { CycleBody, ResultsBody, SetBody } from "../api/cssd-api";
import { INDICATOR_RESULTS, METHODS, type CssdSet } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

// datetime-local text ("2026-12-06T09:30") is the browser's local time; staff are at the hospital.
const optionalLocalDateTime = z
  .string()
  .refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Enter a valid date and time")
  .transform((v) => (v === "" ? null : new Date(v).toISOString()));

// Contents typed one instrument per line, "2 x Mayo scissors" or just "Mayo scissors".
export function parseContents(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(\d{1,3})\s*[xX×]\s*(.+)$/.exec(line);
      return m ? { name: m[2]!.trim(), quantity: Number(m[1]) } : { name: line, quantity: 1 };
    });
}

export const contentsToText = (items: CssdSet["contents"]) => items.map((i) => (i.quantity === 1 ? i.name : `${i.quantity} x ${i.name}`)).join("\n");

export const setSchema = z.object({
  code: z.string().trim().min(1, "Enter a short code").max(30),
  name: z.string().trim().min(2, "Enter the set name").max(120),
  contents: z
    .string()
    .transform(parseContents)
    .refine((items) => items.length <= 200, "At most 200 lines")
    .refine((items) => items.every((i) => i.quantity >= 1 && i.quantity <= 500 && i.name.length <= 120), "Each line: a name up to 120 characters, quantity 1 to 500"),
  departmentId: z.string().transform((v) => v || null),
  sterileDays: z
    .string()
    .regex(/^\d{1,3}$/, "Enter days, e.g. 30")
    .transform(Number)
    .refine((n) => n >= 1 && n <= 365, "Between 1 and 365 days"),
  isActive: z.boolean(),
});
export type SetFormInput = z.input<typeof setSchema>;
export type SetFormValues = z.output<typeof setSchema>;
export const toSetBody = (v: SetFormValues): SetBody => ({ ...v, code: v.code.toUpperCase() });

export const issueSchema = z.object({
  departmentId: z.string().min(1, "Choose the department"),
  note: optional(300),
});
export type IssueFormInput = z.input<typeof issueSchema>;
export type IssueFormValues = z.output<typeof issueSchema>;

export const returnSchema = z.object({ note: optional(300) });
export type ReturnFormInput = z.input<typeof returnSchema>;
export type ReturnFormValues = z.output<typeof returnSchema>;

export const cycleSchema = z.object({
  sterilizerName: z.string().trim().min(1, "Enter the steriliser").max(80),
  loadNumber: z.string().trim().min(1, "Enter the load number").max(40),
  method: z.enum(METHODS, { error: "Choose the method" }),
  setIds: z.array(z.string()).min(1, "Choose at least one set").max(50, "At most 50 sets in one load"),
  note: optional(500),
});
export type CycleFormInput = z.input<typeof cycleSchema>;
export type CycleFormValues = z.output<typeof cycleSchema>;
export const toCycleBody = (v: CycleFormValues): CycleBody => v;

// A recorded PASS or FAIL cannot be changed; the form only sends what moved off "Pending".
export const resultsSchema = z.object({
  // A recorded result shows as a disabled select, which may submit nothing: optional.
  chemicalResult: z.enum(INDICATOR_RESULTS).optional(),
  biologicalResult: z.enum(INDICATOR_RESULTS).optional(),
  endedAt: optionalLocalDateTime,
  note: optional(500),
});
export type ResultsFormInput = z.input<typeof resultsSchema>;
export type ResultsFormValues = z.output<typeof resultsSchema>;

const sameMinute = (a: string, b: string | null) => b !== null && Math.floor(Date.parse(a) / 60_000) === Math.floor(Date.parse(b) / 60_000);

export function toResultsBody(v: ResultsFormValues, before: { version: number; chemicalResult: string; biologicalResult: string; endedAt: string | null }): ResultsBody {
  return {
    version: before.version,
    ...(v.chemicalResult && v.chemicalResult !== before.chemicalResult ? { chemicalResult: v.chemicalResult } : {}),
    ...(v.biologicalResult && v.biologicalResult !== before.biologicalResult ? { biologicalResult: v.biologicalResult } : {}),
    // The picker shows minutes only: a saved end time is unchanged while its minute is.
    ...(v.endedAt !== null && !sameMinute(v.endedAt, before.endedAt) ? { endedAt: v.endedAt } : {}),
    note: v.note,
  };
}

// An instant back to datetime-local text in the browser's zone, for editing.
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
