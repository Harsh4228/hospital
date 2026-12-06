import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema, phoneSchema } from '../../common/phone.ts';

export const LEAD_SOURCES = ['WALK_IN', 'PHONE', 'WEBSITE', 'CAMP', 'REFERRAL', 'CAMPAIGN'] as const;
export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'APPOINTMENT_BOOKED', 'CONVERTED', 'LOST'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const CAMPAIGN_CHANNELS = ['SMS', 'WHATSAPP', 'EMAIL', 'CAMP', 'SOCIAL', 'PRINT', 'OTHER'] as const;
export const REFERRAL_KINDS = ['DOCTOR', 'AGENT', 'HOSPITAL', 'OTHER'] as const;
export const COMPLAINT_CATEGORIES = ['CLINICAL_CARE', 'STAFF_BEHAVIOUR', 'BILLING', 'WAITING_TIME', 'FACILITIES', 'FOOD', 'OTHER'] as const;
export const COMPLAINT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type ComplaintSeverity = (typeof COMPLAINT_SEVERITIES)[number];
export const COMPLAINT_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

// Hours to resolve a complaint, by severity.
export const COMPLAINT_TARGET_HOURS: Record<ComplaintSeverity, number> = { HIGH: 24, MEDIUM: 72, LOW: 168 };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const optionalDay = isoDay.nullish().transform((v) => v ?? null);
const optionalId = z.uuid().nullish().transform((v) => v ?? null);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Enter a month as YYYY-MM');

export const idParams = z.object({ id: z.uuid() });

// ---- Leads -------------------------------------------------------------------------------------

export const listLeadsQuery = paginationQuery.extend({
  status: z.enum(LEAD_STATUSES).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  ownerId: z.uuid().optional(),
  campaignId: z.uuid().optional(),
  sort: sortQuery(['fullName', 'createdAt', 'nextFollowUpOn']),
});

export const leadBody = z.object({
  fullName: z.string().trim().min(2, 'Enter the caller’s name').max(120),
  phone: phoneSchema,
  source: z.enum(LEAD_SOURCES),
  interest: optionalText(200),
  departmentId: optionalId,
  campaignId: optionalId,
  referralSourceId: optionalId,
  ownerId: optionalId,
  nextFollowUpOn: optionalDay,
  note: optionalText(500),
});

export const updateLeadBody = leadBody.extend({ version });

export const leadStatusBody = z
  .object({
    version,
    status: z.enum(['CONTACTED', 'APPOINTMENT_BOOKED', 'CONVERTED', 'LOST']),
    lostReason: optionalText(300),
    patientId: optionalId,
  })
  .refine((b) => b.status !== 'LOST' || !!b.lostReason, { path: ['lostReason'], message: 'Give the reason the enquiry was lost' });

// ---- Tasks -------------------------------------------------------------------------------------

export const listTasksQuery = paginationQuery.extend({
  due: z.enum(['TODAY', 'OVERDUE', 'OPEN', 'DONE']).optional(),
  mine: booleanQuery,
  ownerId: z.uuid().optional(),
  leadId: z.uuid().optional(),
});

export const createTaskBody = z.object({
  leadId: z.uuid(),
  dueOn: isoDay,
  note: optionalText(300),
  ownerId: optionalId,
});

export const completeTaskBody = z.object({ version, outcome: z.string().trim().min(2, 'Write what happened').max(500) });

// ---- Campaigns ---------------------------------------------------------------------------------

export const listCampaignsQuery = paginationQuery;

export const campaignBody = z.object({
  name: z.string().trim().min(2, 'Name the campaign').max(120),
  channel: z.enum(CAMPAIGN_CHANNELS),
  audience: optionalText(500),
  startsOn: isoDay,
  endsOn: optionalDay,
});

export const updateCampaignBody = campaignBody.extend({ version, isActive: z.boolean().optional() });

export const campaignMessageBody = z.object({ body: z.string().trim().min(5, 'Write the message').max(600) });

// ---- Referral sources --------------------------------------------------------------------------

export const listReferralSourcesQuery = paginationQuery.extend({ activeOnly: booleanQuery });

export const referralSourceBody = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(120),
  kind: z.enum(REFERRAL_KINDS),
  phone: optionalPhoneSchema,
  organisation: optionalText(120),
});

export const updateReferralSourceBody = referralSourceBody.extend({ version, isActive: z.boolean().optional() });

export const referralReportQuery = z.object({ from: month.optional(), to: month.optional() });

// ---- Complaints --------------------------------------------------------------------------------

export const listComplaintsQuery = paginationQuery.extend({
  status: z.enum(COMPLAINT_STATUSES).optional(),
  severity: z.enum(COMPLAINT_SEVERITIES).optional(),
  category: z.enum(COMPLAINT_CATEGORIES).optional(),
  assignedTo: z.uuid().optional(),
  patientId: z.uuid().optional(),
  sort: sortQuery(['createdAt', 'severity']),
});

export const complaintBody = z.object({
  patientId: optionalId,
  complainantName: z.string().trim().min(2, 'Enter who is complaining').max(120),
  complainantPhone: optionalPhoneSchema,
  category: z.enum(COMPLAINT_CATEGORIES),
  severity: z.enum(COMPLAINT_SEVERITIES),
  description: z.string().trim().min(5, 'Describe the complaint').max(2000),
  assignedTo: optionalId,
});

export const updateComplaintBody = z.object({
  version,
  category: z.enum(COMPLAINT_CATEGORIES),
  severity: z.enum(COMPLAINT_SEVERITIES),
  description: z.string().trim().min(5, 'Describe the complaint').max(2000),
  assignedTo: optionalId,
});

export const complaintStatusBody = z
  .object({
    version,
    status: z.enum(['IN_PROGRESS', 'RESOLVED', 'CLOSED']),
    resolution: optionalText(2000),
  })
  .refine((b) => b.status !== 'RESOLVED' || !!b.resolution, { path: ['resolution'], message: 'Write how it was resolved' });

export const listFeedbackQuery = paginationQuery.pick({ page: true, pageSize: true });

export type ListLeadsQuery = z.infer<typeof listLeadsQuery>;
export type LeadInput = z.infer<typeof leadBody>;
export type UpdateLeadInput = z.infer<typeof updateLeadBody>;
export type LeadStatusInput = z.infer<typeof leadStatusBody>;
export type ListTasksQuery = z.infer<typeof listTasksQuery>;
export type CreateTaskInput = z.infer<typeof createTaskBody>;
export type CampaignInput = z.infer<typeof campaignBody>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignBody>;
export type ListReferralSourcesQuery = z.infer<typeof listReferralSourcesQuery>;
export type ReferralSourceInput = z.infer<typeof referralSourceBody>;
export type UpdateReferralSourceInput = z.infer<typeof updateReferralSourceBody>;
export type ListComplaintsQuery = z.infer<typeof listComplaintsQuery>;
export type ComplaintInput = z.infer<typeof complaintBody>;
export type UpdateComplaintInput = z.infer<typeof updateComplaintBody>;
export type ComplaintStatusInput = z.infer<typeof complaintStatusBody>;
