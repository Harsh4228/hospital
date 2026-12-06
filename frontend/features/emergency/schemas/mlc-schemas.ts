import { z } from "zod";
import { INTIMATION_MODES, MLC_TYPES, type IntimationMode, type MlcType } from "../types";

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

export interface MlcBody {
  type: MlcType;
  reason: string;
  injuryDescription: string | null;
  broughtByName: string | null;
  broughtByRelation: string | null;
  broughtByPhone: string | null;
}

export interface IntimationBody {
  policeStation: string;
  officerName: string | null;
  officerBadge: string | null;
  intimatedAt: string;
  mode: IntimationMode;
  referenceNumber: string | null;
}

export const mlcSchema = z.object({
  type: z.enum(MLC_TYPES, { error: "Choose the kind of case" }),
  reason: z.string().trim().min(3, "Say why this is a medico-legal case").max(300),
  injuryDescription: optional(2000),
  broughtByName: optional(120),
  broughtByRelation: optional(40),
  broughtByPhone: z
    .string()
    .trim()
    .refine((v) => v === "" || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code")
    .transform((v) => (v ? v.replace(/[\s-]/g, "") : null)),
});
export type MlcFormInput = z.input<typeof mlcSchema>;
export type MlcFormValues = z.output<typeof mlcSchema>;

// The time is typed as local "YYYY-MM-DDTHH:MM" (datetime-local) and sent as an instant.
export const intimationSchema = z.object({
  policeStation: z.string().trim().min(2, "Enter the police station").max(120),
  officerName: optional(120),
  officerBadge: optional(40),
  intimatedAt: z
    .string()
    .min(1, "Enter when the police were told")
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Enter a valid date and time")
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, "This time is in the future")
    .transform((v) => new Date(v).toISOString()),
  mode: z.enum(INTIMATION_MODES),
  referenceNumber: optional(60),
});
export type IntimationFormInput = z.input<typeof intimationSchema>;
export type IntimationFormValues = z.output<typeof intimationSchema>;

export const referenceSchema = z.object({ referenceNumber: z.string().trim().min(1, "Enter the number").max(60) });
export const mlcErrorSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });

// datetime-local value for "now" in the browser's zone (staff are in the hospital).
export function localNow(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}
