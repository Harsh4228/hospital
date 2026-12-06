import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const PAYER_KINDS = ['INSURER', 'TPA', 'CORPORATE', 'SCHEME'] as const;
export const RELATIONSHIPS = ['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER'] as const;
export const PREAUTH_STATUSES = ['DRAFT', 'SUBMITTED', 'QUERY', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'] as const;
export const CLAIM_STATUSES = ['SUBMITTED', 'QUERY', 'SETTLED', 'PARTIALLY_SETTLED', 'REJECTED'] as const;
export type PreauthStatus = (typeof PREAUTH_STATUSES)[number];
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const money = z.coerce.number().int('Amounts are in paise').min(0).max(1_000_000_000_00);
const positiveMoney = money.refine((v) => v > 0, 'Enter an amount above zero');

export const idParams = z.object({ id: z.uuid() });
export const enhancementParams = z.object({ id: z.uuid(), enhancementId: z.uuid() });

// ---- Payers ------------------------------------------------------------------------------------

export const listPayersQuery = paginationQuery.extend({
  kind: z.enum(PAYER_KINDS).optional(),
  active: booleanQuery,
  sort: sortQuery(['name', 'code', 'createdAt']),
});

const payerFields = {
  kind: z.enum(PAYER_KINDS),
  name: z.string().trim().min(2, 'Enter the name').max(160),
  code: z
    .string()
    .trim()
    .min(2, 'Enter a short code')
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, - and _ only')
    .transform((v) => v.toUpperCase()),
  contactName: optionalText(120),
  phone: optionalText(20),
  email: z.email('Enter a valid email').nullish().or(z.literal('')).transform((v) => v || null),
};

export const createPayerBody = z.object(payerFields);
export const updatePayerBody = z.object({ version, ...payerFields, isActive: z.boolean() });

// ---- Policies ----------------------------------------------------------------------------------

export const listPoliciesQuery = z.object({ patientId: z.uuid() });

const policyFields = {
  insurerId: z.uuid(),
  tpaId: z.uuid().nullish().transform((v) => v ?? null),
  memberId: optionalText(60),
  sumInsuredMinor: positiveMoney,
  validFrom: isoDay,
  validTo: isoDay,
  relationship: z.enum(RELATIONSHIPS).default('SELF'),
  primaryHolderName: optionalText(120),
};

const policyNumber = z
  .string()
  .trim()
  .min(4, 'Enter the policy number')
  .max(60)
  .transform((v) => v.replace(/\s+/g, '').toUpperCase());

const datesInOrder = (b: { validFrom: string; validTo: string }) => b.validTo >= b.validFrom;

export const createPolicyBody = z
  .object({ patientId: z.uuid(), policyNumber, ...policyFields })
  .refine(datesInOrder, { path: ['validTo'], message: 'The end date is before the start date' });

export const updatePolicyBody = z
  .object({ version, policyNumber: policyNumber.optional(), ...policyFields, isActive: z.boolean() })
  .refine(datesInOrder, { path: ['validTo'], message: 'The end date is before the start date' });

// ---- Pre-authorisations ------------------------------------------------------------------------

export const listPreauthsQuery = paginationQuery.extend({
  status: z.enum(PREAUTH_STATUSES).optional(),
  patientId: z.uuid().optional(),
  sort: sortQuery(['createdAt', 'preauthNumber', 'requestedMinor']),
});

export const createPreauthBody = z.object({
  policyId: z.uuid(),
  admissionId: z.uuid().nullish().transform((v) => v ?? null),
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis').max(300),
  plannedProcedure: optionalText(300),
  requestedMinor: positiveMoney,
});

// Moves a pre-auth along: submit a draft, record the payer's query or decision, or answer a query.
export const preauthTransitionBody = z.object({
  version,
  status: z.enum(['SUBMITTED', 'QUERY', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED']),
  approvedMinor: money.nullish().transform((v) => v ?? null),
  payerReference: optionalText(80),
  note: optionalText(1000),
});

export const enhancementBody = z.object({
  requestedMinor: positiveMoney,
  reason: z.string().trim().min(3, 'Give the reason').max(500),
});

export const enhancementDecisionBody = z.object({
  approved: z.boolean(),
  approvedMinor: money.nullish().transform((v) => v ?? null),
  note: optionalText(500),
});

// ---- Claims ------------------------------------------------------------------------------------

export const listClaimsQuery = paginationQuery.extend({
  status: z.enum(CLAIM_STATUSES).optional(),
  patientId: z.uuid().optional(),
  // Only claims still waiting on the payer (submitted or in query).
  open: booleanQuery,
  sort: sortQuery(['submittedAt', 'claimNumber', 'claimedMinor']),
});

export const createClaimBody = z.object({
  billId: z.uuid(),
  policyId: z.uuid(),
  preauthId: z.uuid().nullish().transform((v) => v ?? null),
  claimedMinor: positiveMoney,
});

// A query from the payer, the hospital's answer (back to SUBMITTED), or a rejection.
export const claimTransitionBody = z
  .object({
    version,
    status: z.enum(['SUBMITTED', 'QUERY', 'REJECTED']),
    note: optionalText(1000),
  })
  .refine((b) => b.status === 'SUBMITTED' || !!b.note, { path: ['note'], message: 'Write what the payer said' });

export const settleClaimBody = z
  .object({
    version,
    settledMinor: money,
    tdsMinor: money.default(0),
    disallowedMinor: money.default(0),
    disallowanceReason: optionalText(500),
    settledOn: isoDay,
    settlementReference: optionalText(80),
  })
  .refine((b) => b.disallowedMinor === 0 || !!b.disallowanceReason, { path: ['disallowanceReason'], message: 'Give the reason for the disallowance' });

export const uploadDocumentBody = z.object({ title: z.string().trim().min(1, 'Enter a title').max(160) });

export type ListPayersQuery = z.infer<typeof listPayersQuery>;
export type CreatePayerInput = z.infer<typeof createPayerBody>;
export type UpdatePayerInput = z.infer<typeof updatePayerBody>;
export type CreatePolicyInput = z.infer<typeof createPolicyBody>;
export type UpdatePolicyInput = z.infer<typeof updatePolicyBody>;
export type ListPreauthsQuery = z.infer<typeof listPreauthsQuery>;
export type CreatePreauthInput = z.infer<typeof createPreauthBody>;
export type PreauthTransitionInput = z.infer<typeof preauthTransitionBody>;
export type EnhancementInput = z.infer<typeof enhancementBody>;
export type EnhancementDecisionInput = z.infer<typeof enhancementDecisionBody>;
export type ListClaimsQuery = z.infer<typeof listClaimsQuery>;
export type CreateClaimInput = z.infer<typeof createClaimBody>;
export type ClaimTransitionInput = z.infer<typeof claimTransitionBody>;
export type SettleClaimInput = z.infer<typeof settleClaimBody>;
export type UploadDocumentInput = z.infer<typeof uploadDocumentBody>;
