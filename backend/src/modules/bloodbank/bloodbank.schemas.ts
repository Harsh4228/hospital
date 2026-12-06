import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { phoneSchema } from '../../common/phone.ts';

// Blood group strings are the same as the patients module's.
export const BLOOD_GROUPS = ['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export const COMPONENTS = ['WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYO'] as const;
export type Component = (typeof COMPONENTS)[number];
export const DONATION_KINDS = ['WHOLE_BLOOD', 'APHERESIS'] as const;
export const SCREENING_STATUSES = ['PENDING', 'NON_REACTIVE', 'REACTIVE'] as const;
export const UNIT_STATUSES = ['QUARANTINE', 'AVAILABLE', 'ISSUED', 'DISCARDED'] as const;
export const URGENCIES = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const;
export const REQUEST_STATUSES = ['OPEN', 'FULFILLED', 'CANCELLED'] as const;
export const CROSSMATCH_RESULTS = ['COMPATIBLE', 'INCOMPATIBLE'] as const;
export const REACTION_SEVERITIES = ['MILD', 'MODERATE', 'SEVERE'] as const;

// ---- Rules -------------------------------------------------------------------------------------

export const DONOR_MIN_AGE = 18;
export const DONOR_MAX_AGE = 65;
// Days to wait after the last donation, by the kind of the next one.
export const DONATION_INTERVAL_DAYS: Record<(typeof DONATION_KINDS)[number], number> = { WHOLE_BLOOD: 90, APHERESIS: 14 };
export const MIN_HEMOGLOBIN_GDL = 12.5;
export const MIN_WEIGHT_KG = 45;
// Default shelf life from collection, in days.
export const SHELF_LIFE_DAYS: Record<Component, number> = { WHOLE_BLOOD: 35, PRBC: 42, FFP: 365, PLATELETS: 5, CRYO: 365 };
// A unit in stock this close to its expiry is flagged.
export const NEAR_EXPIRY_DAYS: Record<Component, number> = { WHOLE_BLOOD: 7, PRBC: 7, FFP: 30, PLATELETS: 1, CRYO: 30 };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });

export const idParams = z.object({ id: z.uuid() });

// ---- Donors ------------------------------------------------------------------------------------

export const listDonorsQuery = paginationQuery.extend({
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  // Only donors who may give blood today.
  eligible: booleanQuery,
  sort: sortQuery(['fullName', 'donorNumber', 'lastDonationAt', 'createdAt']),
});

const donorFields = {
  fullName: z.string().trim().min(2, 'Enter the donor’s name').max(120),
  phone: phoneSchema,
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullish().transform((v) => v ?? null),
  bloodGroup: z.enum(BLOOD_GROUPS),
  dateOfBirth: isoDay,
  lastDonationAt: isoDay.nullish().transform((v) => v ?? null),
};

export const createDonorBody = z.object(donorFields);

export const updateDonorBody = z.object({
  version,
  ...donorFields,
  // Deferral found at the chair (low Hb, illness, medication ...). Both or neither.
  deferredUntil: isoDay.nullish().transform((v) => v ?? null),
  deferralReason: optionalText(300),
}).refine((b) => !b.deferredUntil || !!b.deferralReason, { path: ['deferralReason'], message: 'Give the reason for the deferral' });

// ---- Donations ---------------------------------------------------------------------------------

export const listDonationsQuery = paginationQuery.extend({
  screeningStatus: z.enum(SCREENING_STATUSES).optional(),
  donorId: z.uuid().optional(),
  sort: sortQuery(['donatedAt']),
});

export const createDonationBody = z.object({
  donorId: z.uuid(),
  kind: z.enum(DONATION_KINDS).default('WHOLE_BLOOD'),
  volumeMl: z.coerce.number().int().min(100).max(600),
  hemoglobinGdl: z.coerce.number().min(0).max(25).nullish().transform((v) => v ?? null),
  weightKg: z.coerce.number().min(0).max(250).nullish().transform((v) => v ?? null),
  // The bags made from the donation, one per component.
  components: z
    .array(z.object({ component: z.enum(COMPONENTS), volumeMl: z.coerce.number().int().min(10).max(600) }))
    .min(1, 'Add at least one bag')
    .max(5)
    .refine((list) => new Set(list.map((c) => c.component)).size === list.length, 'One bag per component'),
  note: optionalText(300),
});

export const screenDonationBody = z.object({
  version,
  status: z.enum(['NON_REACTIVE', 'REACTIVE']),
  note: optionalText(300),
});

// ---- Units (stock) -----------------------------------------------------------------------------

export const listUnitsQuery = paginationQuery.extend({
  status: z.enum(UNIT_STATUSES).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  component: z.enum(COMPONENTS).optional(),
  nearExpiry: booleanQuery,
  // Available, in-date units of the request's component whose group suits its patient.
  forRequest: z.uuid().optional(),
  sort: sortQuery(['expiresAt', 'bagNumber', 'collectedAt']),
});

export const discardUnitBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

// ---- Requests ----------------------------------------------------------------------------------

export const listRequestsQuery = paginationQuery.extend({
  status: z.enum(REQUEST_STATUSES).optional(),
  urgency: z.enum(URGENCIES).optional(),
  patientId: z.uuid().optional(),
  sort: sortQuery(['createdAt', 'requestNumber', 'urgency']),
});

export const createRequestBody = z.object({
  patientId: z.uuid(),
  bloodGroup: z.enum(BLOOD_GROUPS),
  component: z.enum(COMPONENTS),
  units: z.coerce.number().int().min(1).max(20),
  urgency: z.enum(URGENCIES).default('ROUTINE'),
  indication: optionalText(300),
  requiredBy: z.iso.datetime({ offset: true }).nullish().transform((v) => (v ? new Date(v) : null)),
});

export const cancelRequestBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export const crossmatchBody = z.object({
  unitId: z.uuid(),
  result: z.enum(CROSSMATCH_RESULTS),
  note: optionalText(300),
});

export const issueBody = z.object({ version, unitId: z.uuid() });

export const reactionBody = z.object({
  unitId: z.uuid(),
  reaction: z.string().trim().min(3, 'Describe the reaction').max(200),
  severity: z.enum(REACTION_SEVERITIES),
  occurredAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  note: optionalText(500),
});

export type ListDonorsQuery = z.infer<typeof listDonorsQuery>;
export type CreateDonorInput = z.infer<typeof createDonorBody>;
export type UpdateDonorInput = z.infer<typeof updateDonorBody>;
export type ListDonationsQuery = z.infer<typeof listDonationsQuery>;
export type CreateDonationInput = z.infer<typeof createDonationBody>;
export type ScreenDonationInput = z.infer<typeof screenDonationBody>;
export type ListUnitsQuery = z.infer<typeof listUnitsQuery>;
export type ListRequestsQuery = z.infer<typeof listRequestsQuery>;
export type CreateRequestInput = z.infer<typeof createRequestBody>;
export type CrossmatchInput = z.infer<typeof crossmatchBody>;
export type ReactionInput = z.infer<typeof reactionBody>;
