import { z } from "zod";
import type { ProblemBody } from "../api/emr-api";
import { PROBLEM_STATUSES, type EmrProblem } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);

// Same rules as the API: a resolved problem needs the day it resolved, not before onset.
export const problemSchema = z
  .object({
    title: z.string().trim().min(2, "Enter the problem").max(200),
    icd10Code: optional(20),
    onsetDate: optionalDay,
    status: z.enum(PROBLEM_STATUSES),
    resolvedDate: optionalDay,
    notes: optional(2000),
  })
  .superRefine((v, ctx) => {
    if (v.status === "RESOLVED" && !v.resolvedDate) ctx.addIssue({ code: "custom", path: ["resolvedDate"], message: "Enter the date it resolved" });
    if (v.status === "RESOLVED" && v.resolvedDate && v.onsetDate && v.resolvedDate < v.onsetDate) {
      ctx.addIssue({ code: "custom", path: ["resolvedDate"], message: "It cannot resolve before it started" });
    }
  });

export type ProblemFormInput = z.input<typeof problemSchema>;
export type ProblemFormValues = z.output<typeof problemSchema>;

export function toProblemBody(v: ProblemFormValues): ProblemBody {
  return { ...v, icd10Code: v.icd10Code ? v.icd10Code.toUpperCase() : null, resolvedDate: v.status === "RESOLVED" ? v.resolvedDate : null };
}

export function problemDefaults(p?: EmrProblem): ProblemFormInput {
  return {
    title: p?.title ?? "",
    icd10Code: p?.icd10Code ?? "",
    onsetDate: p?.onsetDate ?? "",
    status: p?.status ?? "ACTIVE",
    resolvedDate: p?.resolvedDate ?? "",
    notes: p?.notes ?? "",
  };
}

export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
