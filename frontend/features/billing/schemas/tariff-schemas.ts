import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { CorporateBody, TariffBody } from "../api/billing-api";
import { PATIENT_CATEGORIES, PAYER_KINDS } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

// "80" or "62.5" percent -> basis points.
function percentToBasisPoints(value: string) {
  const trimmed = value.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const bp = Math.round(Number(trimmed) * 100);
  return bp <= 10_000 ? bp : null;
}

export const tariffSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, "Enter a code")
      .max(20)
      .regex(/^[A-Za-z0-9_-]+$/, "Letters, digits, - and _ only"),
    name: z.string().trim().min(2, "Enter a name").max(120),
    payerKind: z.enum(PAYER_KINDS),
    categories: z.array(z.enum(PATIENT_CATEGORIES)),
    corporateId: z.string(),
    payerShare: z.string(),
    note: optional(300),
  })
  .superRefine((v, ctx) => {
    if (v.payerKind === "CORPORATE" && !v.corporateId) ctx.addIssue({ code: "custom", path: ["corporateId"], message: "Choose the company" });
    if (v.payerKind !== "SELF" && percentToBasisPoints(v.payerShare) === null) {
      ctx.addIssue({ code: "custom", path: ["payerShare"], message: "Enter a percent from 0 to 100" });
    }
  })
  .transform(
    (v): { body: TariffBody } => ({
      body: {
        code: v.code.toUpperCase(),
        name: v.name,
        payerKind: v.payerKind,
        categories: v.categories,
        corporateId: v.payerKind === "CORPORATE" ? v.corporateId : null,
        payerShareBasisPoints: v.payerKind === "SELF" ? 0 : (percentToBasisPoints(v.payerShare) ?? 0),
        isActive: true,
        note: v.note,
      },
    }),
  );

export type TariffFormInput = z.input<typeof tariffSchema>;
export type TariffFormValues = z.output<typeof tariffSchema>;

// One price box per service in the rate editor: empty means "master price".
export function parseRate(value: string): { ok: true; priceMinor: number | null } | { ok: false } {
  if (value.trim() === "") return { ok: true, priceMinor: null };
  const minor = parseMoneyToMinor(value);
  return minor === null ? { ok: false } : { ok: true, priceMinor: minor };
}

export const corporateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a code")
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, "Letters, digits, - and _ only"),
  name: z.string().trim().min(2, "Enter the company name").max(160),
  contactName: optional(120),
  phone: optional(20),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email")
    .transform((v) => v || null),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v), "Enter a 15-character GSTIN")
    .transform((v) => v || null),
  address: optional(300),
  creditDays: z
    .string()
    .regex(/^\d{1,3}$/, "Enter days, e.g. 30")
    .refine((v) => Number(v) <= 365, "At most 365 days"),
  creditLimit: z
    .string()
    .trim()
    .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 500000"),
});

export type CorporateFormInput = z.input<typeof corporateSchema>;
export type CorporateFormValues = z.output<typeof corporateSchema>;

export function corporateToBody(v: CorporateFormValues, isActive: boolean): CorporateBody {
  return {
    code: v.code.toUpperCase(),
    name: v.name,
    contactName: v.contactName,
    phone: v.phone,
    email: v.email,
    gstin: v.gstin,
    address: v.address,
    creditDays: Number(v.creditDays),
    creditLimitMinor: v.creditLimit ? parseMoneyToMinor(v.creditLimit) : null,
    isActive,
  };
}
