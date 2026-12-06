import { z } from 'zod';

export const idParams = z.object({ id: z.uuid() });
export const listLinksQuery = z.object({ patientId: z.uuid() });
export const createLinkBody = z.object({ patientId: z.uuid() });

export const verifyBody = z.object({
  token: z.string().min(20).max(100),
  dateOfBirth: z.iso.date('Enter the date of birth'),
  phoneLast4: z.string().regex(/^\d{4}$/, 'Enter the last 4 digits of your phone number'),
});

// ---- Portal extras ----

const day = z.iso.date('Enter a date as YYYY-MM-DD');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const page = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) };

export const FEEDBACK_KINDS = ['FEEDBACK', 'COMPLAINT'] as const;
export const FEEDBACK_CATEGORIES = ['DOCTOR', 'NURSING', 'FRONT_DESK', 'BILLING', 'CLEANLINESS', 'FOOD', 'WAITING_TIME', 'OTHER'] as const;
export const FAMILY_LINK_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'REVOKED'] as const;

// Whose records to read: the patient themself (left out) or an approved family member.
export const forPatientQuery = z.object({ patientId: z.uuid().optional() });
export const departmentsQuery = z.object({});
export const doctorsQuery = z.object({ date: day, departmentId: z.uuid().optional() });
export const slotsQuery = z.object({ doctorId: z.uuid(), date: day });

export const bookBody = z.object({
  patientId: z.uuid().optional(),
  doctorId: z.uuid('Choose a doctor'),
  date: day,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time'),
  reason: optionalText(300),
});

export const cancelBookingBody = z.object({
  patientId: z.uuid().optional(),
  reason: z.string().trim().min(3, 'Tell us why, in a few words').max(300),
});

export const feedbackBody = z.object({
  patientId: z.uuid().optional(),
  appointmentId: z.uuid().nullish().transform((v) => v ?? null),
  kind: z.enum(FEEDBACK_KINDS),
  category: z.enum(FEEDBACK_CATEGORIES),
  rating: z.number().int().min(1, 'Choose 1 to 5 stars').max(5, 'Choose 1 to 5 stars'),
  comment: optionalText(2000),
});

export const familyRequestBody = z.object({
  mrn: z.string().trim().min(3, 'Enter their hospital number (MRN)').max(40),
  dateOfBirth: day,
  relation: z.string().trim().min(2, 'Say how you are related').max(60),
});

export const listFamilyLinksQuery = z.object({ status: z.enum(FAMILY_LINK_STATUSES).optional(), ...page });
export const decideFamilyLinkBody = z.object({ version: z.number().int().positive(), note: optionalText(300) });

export const listFeedbackQuery = z.object({
  kind: z.enum(FEEDBACK_KINDS).optional(),
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
  patientId: z.uuid().optional(),
  maxRating: z.coerce.number().int().min(1).max(5).optional(),
  from: day.optional(),
  to: day.optional(),
  ...page,
});

export type BookInput = z.infer<typeof bookBody>;
export type CancelBookingInput = z.infer<typeof cancelBookingBody>;
export type FeedbackInput = z.infer<typeof feedbackBody>;
export type FamilyRequestInput = z.infer<typeof familyRequestBody>;
export type ListFamilyLinksQuery = z.infer<typeof listFamilyLinksQuery>;
export type DecideFamilyLinkInput = z.infer<typeof decideFamilyLinkBody>;
export type ListFeedbackQuery = z.infer<typeof listFeedbackQuery>;
