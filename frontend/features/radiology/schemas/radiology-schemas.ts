import { z } from "zod";
import type { CreateRadiologyOrderBody } from "../api/radiology-api";
import { PRIORITIES } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const orderSchema = z.object({
  source: z.enum(["WALK_IN", "IPD"]),
  serviceId: z.string().min(1, "Choose the study"),
  bodyPart: optional(80),
  priority: z.enum(PRIORITIES),
  clinicalNotes: optional(1000),
});
export type OrderFormInput = z.input<typeof orderSchema>;
export type OrderFormValues = z.output<typeof orderSchema>;
export const orderToBody = (values: OrderFormValues, patientId: string): CreateRadiologyOrderBody => ({ patientId, orderingDoctorId: null, ...values });

// <input type="datetime-local"> gives "2026-12-06T09:30" in the hospital's time; the API wants an offset.
export const scheduleSchema = z.object({
  scheduledAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose the date and time"),
  room: optional(60),
});
export type ScheduleFormInput = z.input<typeof scheduleSchema>;
export type ScheduleFormValues = z.output<typeof scheduleSchema>;

// Wall-clock time in a time zone to an ISO time with its offset (Asia/Kolkata: +05:30).
export function localToIso(local: string, timeZone: string) {
  const asUtc = new Date(`${local}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(asUtc);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(asUtc.getTime() - (shown - asUtc.getTime())).toISOString();
}

export const reportSchema = z.object({
  findings: z.string().trim().min(1, "Write the findings").max(20_000),
  impression: z.string().trim().min(1, "Write the impression").max(5_000),
});
export type ReportFormValues = z.output<typeof reportSchema>;

export const addendumSchema = z.object({
  text: z.string().trim().min(3, "Write the addendum").max(5_000),
  reason: optional(300),
});
export type AddendumFormInput = z.input<typeof addendumSchema>;
export type AddendumFormValues = z.output<typeof addendumSchema>;

export const cancelSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
export type CancelFormValues = z.output<typeof cancelSchema>;
