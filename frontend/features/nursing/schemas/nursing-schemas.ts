import { z } from "zod";
import type { HandoverBody, IoEntryBody } from "../api/nursing-api";
import { INTAKE_ROUTES, IO_KINDS, MAX_ENTRY_ML, OUTPUT_ROUTES, type IoRoute } from "../types";

// Same limits as the API (backend nursing.schemas.ts).
const sbar = (label: string) => z.string().trim().min(3, `Write the ${label}`).max(2000);

export const handoverSchema = z.object({
  receivedById: z.string().min(1, "Choose who takes over"),
  situation: sbar("situation"),
  background: sbar("background"),
  assessment: sbar("assessment"),
  recommendation: sbar("recommendation"),
});

export type HandoverFormValues = z.output<typeof handoverSchema>;
export const toHandoverBody = (v: HandoverFormValues): HandoverBody => ({ ...v });

export const ioEntrySchema = z
  .object({
    // A datetime-local value in the hospital's time zone, "2026-12-06T09:30".
    recordedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter the time"),
    kind: z.enum(IO_KINDS),
    route: z.string().min(1, "Choose the route"),
    volumeMl: z
      .string()
      .trim()
      .regex(/^\d{1,4}$/, "Volume: whole millilitres, e.g. 250")
      .transform(Number)
      .refine((n) => n >= 1 && n <= MAX_ENTRY_ML, `Enter 1 to ${MAX_ENTRY_ML} ml`),
    note: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v || null),
  })
  .refine((v) => (v.kind === "INTAKE" ? (INTAKE_ROUTES as readonly string[]) : (OUTPUT_ROUTES as readonly string[])).includes(v.route), {
    path: ["route"],
    message: "Choose a route for this kind",
  });

export type IoEntryFormInput = z.input<typeof ioEntrySchema>;
export type IoEntryFormValues = z.output<typeof ioEntrySchema>;

// Minutes the zone is ahead of UTC at an instant (330 for India).
function offsetMinutes(timeZone: string, at: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

// "2026-12-06T09:30" read as hospital local time -> the UTC instant.
export function localToInstant(local: string, timeZone: string) {
  const naive = new Date(`${local}:00Z`);
  let at = new Date(naive.getTime() - offsetMinutes(timeZone, naive) * 60_000);
  at = new Date(naive.getTime() - offsetMinutes(timeZone, at) * 60_000);
  return at;
}

// An instant as a datetime-local value in the hospital's zone.
export function instantToLocal(at: Date, timeZone: string) {
  const s = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return s.replace(" ", "T");
}

export const toIoEntryBody = (v: IoEntryFormValues, timeZone: string): IoEntryBody => ({
  recordedAt: localToInstant(v.recordedAt, timeZone).toISOString(),
  kind: v.kind,
  route: v.route as IoRoute,
  volumeMl: v.volumeMl,
  note: v.note,
});

export const markErrorSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
