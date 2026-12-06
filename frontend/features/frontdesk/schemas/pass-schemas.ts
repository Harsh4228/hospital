import { z } from "zod";
import type { PassBody } from "../api/frontdesk-api";
import { PASS_KINDS } from "../types";

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const passSchema = z.object({
  kind: z.enum(PASS_KINDS),
  visitorName: z.string().trim().min(2, "Enter the visitor's name").max(120),
  relation: optional(40),
  visitorPhone: z
    .string()
    .trim()
    .refine((v) => v === "" || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code")
    .transform((v) => (v ? v.replace(/[\s-]/g, "") : null)),
  validHours: z
    .string()
    .regex(/^\d{1,2}$/, "Enter hours, e.g. 4")
    .transform(Number)
    .refine((n) => n >= 1 && n <= 72, "Enter 1 to 72 hours"),
  note: optional(300),
});

export type PassFormInput = z.input<typeof passSchema>;
export type PassFormValues = z.output<typeof passSchema>;

export const passToBody = (values: PassFormValues, patientId: string): PassBody => ({ patientId, ...values });

export const cancelPassSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });
