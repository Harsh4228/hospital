import { z } from "zod";
import type { SurgeryBody } from "../api/ot-api";
import { ANAESTHESIA_TYPES, PRIORITIES, type OtNotes } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const optionalInt = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), `${label}: a whole number`)
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((n) => n === null || (n >= min && n <= max), `${label} must be between ${min} and ${max}`);

// datetime-local text ("2026-12-06T09:30") is the browser's local time; staff are at the hospital.
const localDateTime = (label: string) =>
  z
    .string()
    .min(1, `Enter the ${label}`)
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Enter a valid date and time")
    .transform((v) => new Date(v).toISOString());

const optionalLocalDateTime = z
  .string()
  .refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Enter a valid date and time")
  .transform((v) => (v === "" ? null : new Date(v).toISOString()));

export const bookingSchema = z
  .object({
    theatreId: z.string().min(1, "Choose a theatre"),
    surgeonId: z.string().min(1, "Choose the surgeon"),
    anaesthetistId: z.string().transform((v) => v || null),
    procedureName: z.string().trim().min(3, "Enter the procedure").max(200),
    anaesthesiaType: z.union([z.enum(ANAESTHESIA_TYPES), z.literal("")]).transform((v) => (v === "" ? null : v)),
    priority: z.enum(PRIORITIES),
    plannedStart: localDateTime("start time"),
    plannedMinutes: z
      .string()
      .regex(/^\d{1,4}$/, "Enter minutes, e.g. 90")
      .transform(Number)
      .refine((n) => n >= 10 && n <= 1440, "Between 10 minutes and 24 hours"),
  })
  .refine((v) => !v.anaesthetistId || v.anaesthetistId !== v.surgeonId, { path: ["anaesthetistId"], message: "Choose someone other than the surgeon" });

export type BookingFormInput = z.input<typeof bookingSchema>;
export type BookingFormValues = z.output<typeof bookingSchema>;
export const toBookingBody = (v: BookingFormValues, patientId: string): SurgeryBody => ({ ...v, patientId, admissionId: null });

export const notesSchema = z
  .object({
    findings: optional(4000),
    procedureDone: optional(4000),
    implants: optional(1000),
    bloodLossMl: optionalInt(0, 20000, "Blood loss"),
    complications: optional(2000),
    asaGrade: optionalInt(1, 6, "ASA grade"),
    airway: optional(200),
    anaesthesiaDrugs: optional(2000),
    anaesthesiaStart: optionalLocalDateTime,
    anaesthesiaEnd: optionalLocalDateTime,
  })
  .refine((v) => !v.anaesthesiaStart || !v.anaesthesiaEnd || v.anaesthesiaEnd > v.anaesthesiaStart, { path: ["anaesthesiaEnd"], message: "End must be after start" });

export type NotesFormInput = z.input<typeof notesSchema>;
export type NotesFormValues = z.output<typeof notesSchema>;

// An instant back to datetime-local text in the browser's zone, for editing.
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function notesToForm(n: OtNotes): NotesFormInput {
  return {
    findings: n.findings ?? "",
    procedureDone: n.procedureDone ?? "",
    implants: n.implants ?? "",
    bloodLossMl: n.bloodLossMl === null ? "" : String(n.bloodLossMl),
    complications: n.complications ?? "",
    asaGrade: n.asaGrade === null ? "" : String(n.asaGrade),
    airway: n.airway ?? "",
    anaesthesiaDrugs: n.anaesthesiaDrugs ?? "",
    anaesthesiaStart: toLocalInput(n.anaesthesiaStart),
    anaesthesiaEnd: toLocalInput(n.anaesthesiaEnd),
  };
}

export const cancelSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
export const addendumSchema = z.object({ note: z.string().trim().min(3, "Write the addendum").max(4000) });
export const theatreSchema = z.object({
  code: z.string().trim().min(1, "Enter a short code").max(20),
  name: z.string().trim().min(2, "Enter the theatre name").max(80),
  isActive: z.boolean(),
});
export type TheatreFormValues = z.infer<typeof theatreSchema>;
