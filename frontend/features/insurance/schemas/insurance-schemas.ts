import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { PayerBody, PolicyBody, SettleBody } from "../api/insurance-api";
import { PAYER_KINDS, RELATIONSHIPS } from "../types";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");

// Rupees typed by staff ("1500" or "1500.50") to paise.
const rupees = (message = "Enter an amount, e.g. 1500 or 1500.50") =>
  z
    .string()
    .trim()
    .refine((v) => parseMoneyToMinor(v) !== null, message)
    .transform((v) => parseMoneyToMinor(v)!);
const positiveRupees = rupees().refine((v) => v > 0, "Enter an amount above zero");
const optionalRupees = z
  .string()
  .trim()
  .refine((v) => v === "" || parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 1500 or 1500.50")
  .transform((v) => (v === "" ? null : parseMoneyToMinor(v)!));

// ---- Payer -------------------------------------------------------------------------------------

export const payerSchema = z.object({
  kind: z.enum(PAYER_KINDS),
  name: z.string().trim().min(2, "Enter the name").max(160),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{2,20}$/, "2 to 20 letters, digits, - or _")
    .transform((v) => v.toUpperCase()),
  contactName: optional(120),
  phone: optional(20),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email")
    .transform((v) => v || null),
  isActive: z.boolean(),
});
export type PayerFormInput = z.input<typeof payerSchema>;
export type PayerFormValues = z.output<typeof payerSchema>;
export const payerToBody = (v: PayerFormValues): PayerBody => ({ kind: v.kind, name: v.name, code: v.code, contactName: v.contactName, phone: v.phone, email: v.email });

// ---- Policy ------------------------------------------------------------------------------------

export const policySchema = (editing: boolean) =>
  z
    .object({
      insurerId: z.string().min(1, "Choose the insurer"),
      tpaId: z.string().transform((v) => v || null),
      // Editing: blank keeps the stored number (never shown in full).
      policyNumber: z
        .string()
        .trim()
        .refine((v) => (editing && v === "") || v.replace(/\s+/g, "").length >= 4, "Enter the policy number")
        .transform((v) => v.replace(/\s+/g, "").toUpperCase()),
      memberId: optional(60),
      sumInsured: positiveRupees,
      validFrom: day,
      validTo: day,
      relationship: z.enum(RELATIONSHIPS),
      primaryHolderName: optional(120),
      isActive: z.boolean(),
    })
    .refine((v) => v.validTo >= v.validFrom, { path: ["validTo"], message: "The end date is before the start date" })
    .refine((v) => v.relationship === "SELF" || !!v.primaryHolderName, { path: ["primaryHolderName"], message: "Enter the primary holder's name" });
export type PolicyFormInput = z.input<ReturnType<typeof policySchema>>;
export type PolicyFormValues = z.output<ReturnType<typeof policySchema>>;
export const policyToBody = (v: PolicyFormValues): PolicyBody => ({
  insurerId: v.insurerId,
  tpaId: v.tpaId,
  memberId: v.memberId,
  sumInsuredMinor: v.sumInsured,
  validFrom: v.validFrom,
  validTo: v.validTo,
  relationship: v.relationship,
  primaryHolderName: v.relationship === "SELF" ? null : v.primaryHolderName,
});

// ---- Pre-auth ----------------------------------------------------------------------------------

export const preauthSchema = z.object({
  policyId: z.string().min(1, "Choose the policy"),
  admissionId: z.string().transform((v) => v || null),
  diagnosis: z.string().trim().min(2, "Enter the diagnosis").max(300),
  plannedProcedure: optional(300),
  requested: positiveRupees,
});
export type PreauthFormInput = z.input<typeof preauthSchema>;
export type PreauthFormValues = z.output<typeof preauthSchema>;

export const preauthDecisionSchema = z
  .object({
    status: z.enum(["SUBMITTED", "QUERY", "APPROVED", "PARTIALLY_APPROVED", "REJECTED"]),
    approved: optionalRupees,
    payerReference: optional(80),
    note: optional(1000),
  })
  .refine((v) => v.status !== "PARTIALLY_APPROVED" || (v.approved ?? 0) > 0, { path: ["approved"], message: "Enter the amount approved" })
  .refine((v) => (v.status !== "QUERY" && v.status !== "REJECTED") || !!v.note, { path: ["note"], message: "Write what the payer said" });
export type PreauthDecisionInput = z.input<typeof preauthDecisionSchema>;
export type PreauthDecisionValues = z.output<typeof preauthDecisionSchema>;

export const enhancementSchema = z.object({ requested: positiveRupees, reason: z.string().trim().min(3, "Give the reason").max(500) });

// ---- Claim -------------------------------------------------------------------------------------

export const claimSchema = z.object({
  policyId: z.string().min(1, "Choose the policy"),
  billId: z.string().min(1, "Choose the bill"),
  preauthId: z.string().transform((v) => v || null),
  claimed: positiveRupees,
});
export type ClaimFormInput = z.input<typeof claimSchema>;
export type ClaimFormValues = z.output<typeof claimSchema>;

export const settleSchema = z
  .object({
    settled: rupees(),
    tds: optionalRupees,
    disallowed: optionalRupees,
    disallowanceReason: optional(500),
    settledOn: day,
    settlementReference: optional(80),
  })
  .refine((v) => !v.disallowed || !!v.disallowanceReason, { path: ["disallowanceReason"], message: "Give the reason for the disallowance" });
export type SettleFormInput = z.input<typeof settleSchema>;
export type SettleFormValues = z.output<typeof settleSchema>;
export const settleToBody = (v: SettleFormValues, version: number): SettleBody => ({
  version,
  settledMinor: v.settled,
  tdsMinor: v.tds ?? 0,
  disallowedMinor: v.disallowed ?? 0,
  disallowanceReason: v.disallowed ? v.disallowanceReason : null,
  settledOn: v.settledOn,
  settlementReference: v.settlementReference,
});

export const noteSchema = z.object({ note: optional(1000) });
