import { z } from "zod";
import { CONSENT_TYPES, CONSENT_TYPES_NEEDING_DETAILS } from "../types";

// Recording a consent. The same rules as the API: some types need details, a guardian says how
// they are related, and there is a signature or a scanned form.

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

export const consentSchema = z
  .object({
    type: z.enum(CONSENT_TYPES, "Choose what the consent is for"),
    details: optional(500),
    givenBy: z.enum(["PATIENT", "GUARDIAN"]),
    signerName: z.string().trim().min(1, "Enter who signed").max(120),
    signerRelation: optional(60),
    witnessName: optional(120),
    language: optional(40),
    signaturePng: z.string().nullable(),
    documentId: z.string().transform((value) => value || null),
  })
  .superRefine((form, ctx) => {
    if (CONSENT_TYPES_NEEDING_DETAILS.includes(form.type) && !form.details) ctx.addIssue({ code: "custom", path: ["details"], message: "Say what the consent is for" });
    if (form.givenBy === "GUARDIAN" && !form.signerRelation) ctx.addIssue({ code: "custom", path: ["signerRelation"], message: "Say how the guardian is related" });
    if (!form.signaturePng && !form.documentId) ctx.addIssue({ code: "custom", path: ["signaturePng"], message: "Have them sign, or choose the scanned form" });
  });

export type ConsentFormInput = z.input<typeof consentSchema>;
export type ConsentBody = z.output<typeof consentSchema>;

export const withdrawSchema = z.object({ reason: z.string().trim().min(1, "Give the reason").max(300) });
