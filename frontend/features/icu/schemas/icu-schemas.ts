import { z } from "zod";
import type { IcuEntryBody } from "../api/icu-api";
import { VENT_MODES } from "../types";

// Every reading is optional text in the form; empty means "not measured this hour".
const reading = (min: number, max: number, label: string, decimals = false) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (decimals ? /^\d{1,3}(\.\d)?$/ : /^\d{1,4}$/).test(v), decimals ? `${label}: a number like 37.2` : `${label}: a whole number`)
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((n) => n === null || (n >= min && n <= max), `${label} must be between ${min} and ${max}`);

export const icuEntrySchema = z
  .object({
    recordedAt: z.string().min(1, "Choose the hour"),
    heartRate: reading(20, 250, "Heart rate"),
    systolic: reading(40, 260, "Systolic"),
    diastolic: reading(20, 160, "Diastolic"),
    spo2: reading(50, 100, "SpO2"),
    respRate: reading(4, 60, "Resp. rate"),
    temperatureC: reading(30, 43, "Temperature", true),
    gcs: reading(3, 15, "GCS"),
    urineMl: reading(0, 2000, "Urine"),
    ventMode: z.union([z.enum(VENT_MODES), z.literal("")]).transform((v) => (v === "" ? null : v)),
    fio2: reading(21, 100, "FiO2"),
    peep: reading(0, 25, "PEEP"),
    tidalVolumeMl: reading(100, 1000, "Tidal volume"),
    ventRate: reading(4, 40, "Vent rate"),
    note: z
      .string()
      .trim()
      .max(500)
      .transform((v) => v || null),
  })
  .refine((v) => v.systolic === null || v.diastolic === null || v.systolic > v.diastolic, { path: ["diastolic"], message: "Diastolic must be lower than systolic" })
  .refine(
    (v) => Object.entries(v).some(([k, x]) => k !== "recordedAt" && k !== "note" && x !== null),
    { path: ["heartRate"], message: "Enter at least one reading" },
  );

export type IcuEntryFormInput = z.input<typeof icuEntrySchema>;
export type IcuEntryFormValues = z.output<typeof icuEntrySchema>;

export const toEntryBody = (v: IcuEntryFormValues): IcuEntryBody => ({ ...v });

export const markErrorSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });

// The last `count` whole hours in the hospital's zone, newest first, as instants. India's local
// whole hours fall at :30 UTC, so the hour is rounded in the zone, not in UTC.
export function recentHours(timeZone: string, now = new Date(), count = 24) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, minute: "2-digit", second: "2-digit" }).formatToParts(now);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const top = Math.floor(now.getTime() / 1000) * 1000 - (minute * 60 + second) * 1000;
  return Array.from({ length: count }, (_, i) => new Date(top - i * 3_600_000));
}
