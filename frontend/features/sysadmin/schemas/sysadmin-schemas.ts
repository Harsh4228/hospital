import { z } from "zod";
import type { AnnouncementBody, BackupBody } from "../api/sysadmin-api";
import { ANNOUNCEMENT_KINDS, BACKUP_STATUSES, BACKUP_TYPES, SEVERITIES, type Announcement } from "../types";

// <input type="datetime-local"> values ("2026-12-06T09:30"), read in the browser's time zone.
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Enter the date and time");
const optionalLocalDateTime = z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v), "Enter the date and time");

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const announcementSchema = z
  .object({
    kind: z.enum(ANNOUNCEMENT_KINDS),
    title: z.string().trim().min(2, "Enter a title").max(120),
    message: z.string().trim().min(2, "Enter the message").max(2000),
    severity: z.enum(SEVERITIES, { error: "Choose how serious it is" }),
    startsAt: localDateTime,
    endsAt: optionalLocalDateTime,
    // Comma-separated role keys; blank for everyone.
    audience: z.string().trim().max(500),
  })
  .refine((v) => v.endsAt === "" || new Date(v.endsAt) > new Date(v.startsAt), { message: "The end must be after the start", path: ["endsAt"] });

export type AnnouncementFormInput = z.input<typeof announcementSchema>;
export type AnnouncementFormValues = z.output<typeof announcementSchema>;

export function announcementToBody(v: AnnouncementFormValues): AnnouncementBody {
  return {
    kind: v.kind,
    title: v.title,
    message: v.message,
    severity: v.severity,
    startsAt: new Date(v.startsAt).toISOString(),
    endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : null,
    audienceRoleKeys: [...new Set(v.audience.split(",").map((k) => k.trim()).filter(Boolean))],
  };
}

// ISO -> the browser-local value a datetime-local input shows.
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function announcementDefaults(a?: Announcement): AnnouncementFormInput {
  return {
    kind: a?.kind ?? "GENERAL",
    title: a?.title ?? "",
    message: a?.message ?? "",
    severity: a?.severity ?? "INFO",
    startsAt: toLocalInput(a?.startsAt ?? new Date().toISOString()),
    endsAt: toLocalInput(a?.endsAt ?? null),
    audience: a?.audienceRoleKeys.join(", ") ?? "",
  };
}

export const backupSchema = z.object({
  ranAt: localDateTime,
  type: z.enum(BACKUP_TYPES),
  status: z.enum(BACKUP_STATUSES),
  sizeMb: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), "Enter a whole number of MB")
    .transform((v) => (v === "" ? null : Number(v))),
  location: optional(300),
  note: optional(1000),
});

export type BackupFormInput = z.input<typeof backupSchema>;
export type BackupFormValues = z.output<typeof backupSchema>;

export function backupToBody(v: BackupFormValues): BackupBody {
  return { ranAt: new Date(v.ranAt).toISOString(), type: v.type, status: v.status, sizeMb: v.sizeMb, location: v.location, note: v.note };
}
