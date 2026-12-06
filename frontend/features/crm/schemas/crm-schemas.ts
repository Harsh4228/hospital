import { z } from "zod";
import type { CampaignBody, ComplaintBody, LeadBody, ReferralSourceBody } from "../api/crm-api";
import { CAMPAIGN_CHANNELS, COMPLAINT_CATEGORIES, COMPLAINT_SEVERITIES, LEAD_SOURCES, REFERRAL_KINDS } from "../types";

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
export function normalizePhone(v: string) {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d) ? d : null;
}

const PHONE_MESSAGE = "Enter a 10-digit mobile number, or a landline with its STD code";
const phone = z.string().refine((v) => normalizePhone(v) !== null, PHONE_MESSAGE).transform((v) => normalizePhone(v)!);
const optionalPhone = z
  .string()
  .refine((v) => v.trim() === "" || normalizePhone(v) !== null, PHONE_MESSAGE)
  .transform((v) => (v.trim() ? normalizePhone(v) : null));
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);
const optionalId = z.string().transform((v) => v || null);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");
const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);
const choice = <T extends readonly [string, ...string[]]>(values: T, message: string) => z.string().refine((v): v is T[number] => (values as readonly string[]).includes(v), message).transform((v) => v as T[number]);

export const leadSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the caller's name").max(120),
  phone,
  source: choice(LEAD_SOURCES, "Choose where the enquiry came from"),
  interest: optional(200),
  departmentId: optionalId,
  campaignId: optionalId,
  referralSourceId: optionalId,
  ownerId: optionalId,
  nextFollowUpOn: optionalDay,
  note: optional(500),
});
export type LeadFormInput = z.input<typeof leadSchema>;
export type LeadFormValues = z.output<typeof leadSchema>;
export const leadToBody = (v: LeadFormValues): LeadBody => v;

export const lostSchema = z.object({ lostReason: z.string().trim().min(3, "Give the reason the enquiry was lost").max(300) });

export const taskSchema = z.object({ dueOn: day, note: optional(300), ownerId: optionalId });
export type TaskFormInput = z.input<typeof taskSchema>;
export type TaskFormValues = z.output<typeof taskSchema>;

export const outcomeSchema = z.object({ outcome: z.string().trim().min(2, "Write what happened").max(500) });

export const campaignSchema = z
  .object({
    name: z.string().trim().min(2, "Name the campaign").max(120),
    channel: choice(CAMPAIGN_CHANNELS, "Choose the channel"),
    audience: optional(500),
    startsOn: day,
    endsOn: optionalDay,
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, { path: ["endsOn"], message: "The end is before the start" });
export type CampaignFormInput = z.input<typeof campaignSchema>;
export type CampaignFormValues = z.output<typeof campaignSchema>;
export const campaignToBody = (v: CampaignFormValues): CampaignBody => v;

export const messageSchema = z.object({ body: z.string().trim().min(5, "Write the message").max(600) });

export const referralSourceSchema = z.object({
  name: z.string().trim().min(2, "Enter the name").max(120),
  kind: choice(REFERRAL_KINDS, "Choose the kind"),
  phone: optionalPhone,
  organisation: optional(120),
});
export type ReferralSourceFormInput = z.input<typeof referralSourceSchema>;
export type ReferralSourceFormValues = z.output<typeof referralSourceSchema>;
export const referralSourceToBody = (v: ReferralSourceFormValues): ReferralSourceBody => v;

export const complaintSchema = z.object({
  complainantName: z.string().trim().min(2, "Enter who is complaining").max(120),
  complainantPhone: optionalPhone,
  category: choice(COMPLAINT_CATEGORIES, "Choose the category"),
  severity: choice(COMPLAINT_SEVERITIES, "Choose the severity"),
  description: z.string().trim().min(5, "Describe the complaint").max(2000),
  assignedTo: optionalId,
});
export type ComplaintFormInput = z.input<typeof complaintSchema>;
export type ComplaintFormValues = z.output<typeof complaintSchema>;
export const complaintToBody = (v: ComplaintFormValues, patientId: string | null): ComplaintBody => ({ patientId, ...v });

export const resolutionSchema = z.object({ resolution: z.string().trim().min(3, "Write how it was resolved").max(2000) });
