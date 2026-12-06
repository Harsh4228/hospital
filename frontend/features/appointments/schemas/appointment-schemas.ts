import { z } from "zod";

// Form schema for booking. The doctor and slot are chosen by clicking, so they arrive as plain
// values; the rest is typed.

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

export const bookingSchema = z
  .object({
    kind: z.enum(["SCHEDULED", "WALK_IN"]),
    date: z.string().min(1, "Choose a day"),
    doctorId: z.string().min(1, "Choose a doctor"),
    time: z.string(),
    visitType: z.enum(["NEW", "FOLLOW_UP"]),
    reason: optional(300),
    note: optional(500),
    channel: z.enum(["FRONT_DESK", "WALK_IN", "PHONE", "ONLINE", "WHATSAPP"]),
    mode: z.enum(["IN_PERSON", "TELECONSULT"]),
    videoLink: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "Enter the full https:// link")
      .transform((v) => v || null),
    notifyPatient: z.boolean(),
  })
  .superRefine((form, ctx) => {
    if (form.kind === "WALK_IN" && form.mode === "TELECONSULT") ctx.addIssue({ code: "custom", path: ["mode"], message: "A walk-in is here in person" });
    if (form.kind === "SCHEDULED" && !form.time) ctx.addIssue({ code: "custom", path: ["time"], message: "Choose a time" });
  });

export type BookingFormInput = z.input<typeof bookingSchema>;
export type BookingFormValues = z.output<typeof bookingSchema>;

export interface BookingBody {
  patientId: string;
  doctorId: string;
  date: string;
  time: string | null;
  kind: "SCHEDULED" | "WALK_IN";
  visitType: "NEW" | "FOLLOW_UP";
  reason: string | null;
  note: string | null;
  channel: "FRONT_DESK" | "WALK_IN" | "PHONE" | "ONLINE" | "WHATSAPP";
  mode: "IN_PERSON" | "TELECONSULT";
  videoLink: string | null;
  notifyPatient: boolean;
}

export function bookingToBody(values: BookingFormValues, patientId: string): BookingBody {
  const walkIn = values.kind === "WALK_IN";
  return {
    ...values,
    patientId,
    time: walkIn ? null : values.time,
    channel: walkIn ? "WALK_IN" : values.channel,
    mode: walkIn ? "IN_PERSON" : values.mode,
    videoLink: !walkIn && values.mode === "TELECONSULT" ? values.videoLink : null,
    notifyPatient: !walkIn && values.notifyPatient,
  };
}

export const cancelSchema = z.object({ reason: z.string().trim().min(1, "Give the reason").max(300) });
