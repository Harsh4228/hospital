import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery } from '../../common/pagination.ts';

const id = z.uuid();
const day = z.iso.date('Enter a date as YYYY-MM-DD');

export const idParams = z.object({ id });

export const labSampleTypeSchema = z.enum([
  'BLOOD',
  'SERUM',
  'PLASMA',
  'URINE',
  'STOOL',
  'CSF',
  'SWAB',
  'SPUTUM',
  'OTHER',
]);

export const labOrderStatusSchema = z.enum([
  'ORDERED',
  'COLLECTED',
  'RESULT_ENTERED',
  'VERIFIED',
  'CANCELLED',
]);

export const labOrderSourceSchema = z.enum(['OPD', 'IPD', 'WALK_IN']);

export const labResultFlagSchema = z.enum(['NORMAL', 'L', 'H', 'LL', 'HH']);

export const listLabTestsQuery = paginationQuery.extend({
  isActive: booleanQuery,
  sampleType: labSampleTypeSchema.optional(),
});

export const labTestRangeInputSchema = z.object({
  gender: z.enum(['ANY', 'MALE', 'FEMALE']).default('ANY'),
  minAgeMonths: z.coerce.number().int().min(0).default(0),
  maxAgeMonths: z.coerce.number().int().min(0).default(2400),
  normalLow: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  normalHigh: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  criticalLow: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  criticalHigh: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
});

export const labTestParameterInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(30).nullish().transform((v) => v || null),
  decimalPlaces: z.coerce.number().int().min(0).max(5).default(1),
  defaultNormalLow: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  defaultNormalHigh: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  defaultCriticalLow: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  defaultCriticalHigh: z.coerce.number().nullish().transform((v) => (v === undefined ? null : v)),
  position: z.coerce.number().int().default(0),
  ranges: z.array(labTestRangeInputSchema).optional().default([]),
});

export const createLabTestBody = z.object({
  serviceId: id,
  sampleType: labSampleTypeSchema,
  turnaroundHours: z.coerce.number().int().min(1).nullish().transform((v) => v || null),
  isActive: z.boolean().default(true),
  parameters: z.array(labTestParameterInputSchema).default([]),
});

export const updateLabTestBody = z.object({
  sampleType: labSampleTypeSchema.optional(),
  turnaroundHours: z.coerce.number().int().min(1).nullish().transform((v) => (v === undefined ? undefined : v || null)),
  isActive: z.boolean().optional(),
  parameters: z.array(labTestParameterInputSchema).optional(),
  version,
});

export const listLabOrdersQuery = paginationQuery.extend({
  status: labOrderStatusSchema.optional(),
  patientId: id.optional(),
  source: labOrderSourceSchema.optional(),
  from: day.optional(),
  to: day.optional(),
});

export const createLabOrderBody = z.object({
  patientId: id,
  source: labOrderSourceSchema.default('WALK_IN'),
  sourceId: id.nullish().default(null),
  orderingDoctorId: id.nullish().default(null),
  testIds: z.array(id).min(1, 'Select at least one lab test'),
});

export const cancelLabOrderBody = z.object({
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  version,
});

export const collectSampleBody = z.object({
  sampleType: labSampleTypeSchema,
  version,
});

export const enterResultItemSchema = z.object({
  orderItemId: id,
  parameterId: id,
  value: z.string().trim().min(1, 'Enter result value'),
  notes: z.string().trim().max(300).nullish().transform((v) => v || null),
});

export const enterResultsBody = z.object({
  results: z.array(enterResultItemSchema).min(1, 'Provide at least one result'),
  version,
});

export const correctResultBody = z.object({
  resultId: id,
  value: z.string().trim().min(1, 'Enter corrected value'),
  reason: z.string().trim().min(1, 'Reason for correction is required').max(300),
  version,
});

export const versionBody = z.object({ version });

export type ListLabTestsQuery = z.infer<typeof listLabTestsQuery>;
export type CreateLabTestInput = z.infer<typeof createLabTestBody>;
export type UpdateLabTestInput = z.infer<typeof updateLabTestBody>;
export type ListLabOrdersQuery = z.infer<typeof listLabOrdersQuery>;
export type CreateLabOrderInput = z.infer<typeof createLabOrderBody>;
export type CancelLabOrderInput = z.infer<typeof cancelLabOrderBody>;
export type CollectSampleInput = z.infer<typeof collectSampleBody>;
export type EnterResultsInput = z.infer<typeof enterResultsBody>;
export type CorrectResultInput = z.infer<typeof correctResultBody>;
