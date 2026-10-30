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
  })
  .superRefine((form, ctx) => {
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
}

export function bookingToBody(values: BookingFormValues, patientId: string): BookingBody {
  return { ...values, patientId, time: values.kind === "WALK_IN" ? null : values.time };
}

export const cancelSchema = z.object({ reason: z.string().trim().min(1, "Give the reason").max(300) });
