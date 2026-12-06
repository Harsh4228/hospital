import { z } from "zod";
import type { DonationBody, DonorBody, ReactionBody, RequestBody } from "../api/bloodbank-api";
import { BLOOD_GROUPS, COMPONENTS, URGENCIES } from "../types";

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

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");
const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);

const wholeNumber = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number")
    .transform(Number)
    .refine((n) => n >= min && n <= max, message);

const optionalDecimal = (max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+(\.\d)?$/.test(v) && Number(v) <= max), "Enter a number, e.g. 13.5")
    .transform((v) => (v === "" ? null : Number(v)));

// ---- Donor -------------------------------------------------------------------------------------

export const donorSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the donor's name").max(120),
  phone: z
    .string()
    .trim()
    .refine(isPhone, "Enter a 10-digit mobile number, or a landline with its STD code")
    .transform((v) => v.replace(/[\s-]/g, "")),
  gender: z.enum(["", "MALE", "FEMALE", "OTHER"]).transform((v) => (v === "" ? null : v)),
  bloodGroup: z.enum(BLOOD_GROUPS, { error: "Choose the blood group" }),
  dateOfBirth: day,
  lastDonationAt: optionalDay,
});

export type DonorFormInput = z.input<typeof donorSchema>;
export type DonorFormValues = z.output<typeof donorSchema>;
export const donorToBody = (values: DonorFormValues): DonorBody => values;

// ---- Donation ----------------------------------------------------------------------------------

export const donationSchema = z
  .object({
    kind: z.enum(["WHOLE_BLOOD", "APHERESIS"]),
    volumeMl: wholeNumber(100, 600, "Enter 100 to 600 ml"),
    hemoglobinGdl: optionalDecimal(25),
    weightKg: optionalDecimal(250),
    // One checkbox per component; the volume of each bag beside it.
    components: z.array(z.object({ component: z.enum(COMPONENTS), selected: z.boolean(), volumeMl: z.string() })),
    note: optional(300),
  })
  .superRefine((v, ctx) => {
    const picked = v.components.filter((c) => c.selected);
    if (picked.length === 0) ctx.addIssue({ code: "custom", path: ["components"], message: "Choose at least one bag" });
    v.components.forEach((c, i) => {
      // Same range as the API: a bag holds 10 to 600 ml.
      const ml = c.volumeMl.trim();
      if (c.selected && (!/^\d+$/.test(ml) || Number(ml) < 10 || Number(ml) > 600))
        ctx.addIssue({ code: "custom", path: ["components", i, "volumeMl"], message: "Enter 10 to 600 ml" });
    });
  });

export type DonationFormInput = z.input<typeof donationSchema>;
export type DonationFormValues = z.output<typeof donationSchema>;

export const donationToBody = (values: DonationFormValues, donorId: string): DonationBody => ({
  donorId,
  kind: values.kind,
  volumeMl: values.volumeMl,
  hemoglobinGdl: values.hemoglobinGdl,
  weightKg: values.weightKg,
  components: values.components.filter((c) => c.selected).map((c) => ({ component: c.component, volumeMl: Number(c.volumeMl) })),
  note: values.note,
});

// ---- Request -----------------------------------------------------------------------------------

export const requestSchema = z.object({
  bloodGroup: z.enum(BLOOD_GROUPS, { error: "Choose the patient's blood group" }),
  component: z.enum(COMPONENTS, { error: "Choose the component" }),
  units: wholeNumber(1, 20, "Enter 1 to 20 units"),
  urgency: z.enum(URGENCIES),
  indication: optional(300),
});

export type RequestFormInput = z.input<typeof requestSchema>;
export type RequestFormValues = z.output<typeof requestSchema>;
export const requestToBody = (values: RequestFormValues, patientId: string): RequestBody => ({ patientId, ...values, requiredBy: null });

// ---- Reasons, cross-match, reaction ------------------------------------------------------------

export const reasonSchema = z.object({ reason: z.string().trim().min(3, "Give the reason").max(300) });

export const crossmatchSchema = z.object({
  result: z.enum(["COMPATIBLE", "INCOMPATIBLE"], { error: "Choose the result" }),
  note: optional(300),
});

export const reactionSchema = z.object({
  unitId: z.string().min(1, "Choose the bag"),
  reaction: z.string().trim().min(3, "Describe the reaction").max(200),
  severity: z.enum(["MILD", "MODERATE", "SEVERE"]),
  // datetime-local value in the browser's time.
  occurredAt: z.string().min(1, "Enter when it happened"),
  note: optional(500),
});

export type ReactionFormInput = z.input<typeof reactionSchema>;
export type ReactionFormValues = z.output<typeof reactionSchema>;
export const reactionToBody = (values: ReactionFormValues): ReactionBody => ({ ...values, occurredAt: new Date(values.occurredAt).toISOString() });
