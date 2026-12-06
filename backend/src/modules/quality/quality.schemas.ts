import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';

export const INCIDENT_TYPES = ['MEDICATION_ERROR', 'FALL', 'NEEDLE_STICK', 'NEAR_MISS', 'ADVERSE_DRUG_REACTION', 'EQUIPMENT', 'OTHER'] as const;
export const SEVERITIES = ['NO_HARM', 'MILD', 'MODERATE', 'SEVERE', 'DEATH'] as const;
export const INCIDENT_STATUSES = ['REPORTED', 'UNDER_REVIEW', 'RCA', 'CLOSED'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const DIRECTIONS = ['HIGHER_BETTER', 'LOWER_BETTER'] as const;
export const AUDIT_RESULTS = ['YES', 'NO', 'NOT_APPLICABLE'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const monthString = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Enter a month as YYYY-MM');

export const idParams = z.object({ id: z.uuid() });
export const capaParams = z.object({ id: z.uuid(), capaId: z.uuid() });

// ---- Incidents ---------------------------------------------------------------------------------

export const listIncidentsQuery = paginationQuery.extend({
  status: z.enum(INCIDENT_STATUSES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  type: z.enum(INCIDENT_TYPES).optional(),
  // Every status except CLOSED.
  open: booleanQuery,
  sort: sortQuery(['occurredAt', 'severity', 'incidentNumber', 'createdAt']),
});

export const reportIncidentBody = z.object({
  type: z.enum(INCIDENT_TYPES),
  severity: z.enum(SEVERITIES),
  occurredAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  location: z.string().trim().min(2, 'Say where it happened').max(120),
  patientId: z.uuid().nullish().transform((v) => v ?? null),
  description: z.string().trim().min(10, 'Describe what happened').max(4000),
  anonymous: z.boolean().default(false),
});

export const updateIncidentBody = z.object({
  version,
  status: z.enum(INCIDENT_STATUSES).optional(),
  rcaNotes: optionalText(8000).optional(),
  closureNote: optionalText(2000).optional(),
});

export const createCapaBody = z.object({
  action: z.string().trim().min(3, 'Describe the action').max(500),
  owner: z.string().trim().min(2, 'Name who will do it').max(120),
  dueOn: isoDay,
});

export const updateCapaBody = z.object({ version, done: z.boolean() });

// ---- Indicators --------------------------------------------------------------------------------

export const listIndicatorsQuery = paginationQuery.extend({
  isActive: booleanQuery,
  sort: sortQuery(['name', 'code']),
});

const indicatorFields = {
  code: z.string().trim().min(1).max(20).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(3, 'Name the indicator').max(160),
  numeratorDefinition: z.string().trim().min(3, 'Define the numerator').max(500),
  denominatorDefinition: z.string().trim().min(3, 'Define the denominator').max(500),
  multiplier: z.coerce.number().int().min(1).max(1_000_000).default(100),
  unit: z.string().trim().min(1, 'Give the unit, e.g. %').max(40),
  target: z.coerce.number().min(0).max(1_000_000_000),
  direction: z.enum(DIRECTIONS).default('HIGHER_BETTER'),
};

export const createIndicatorBody = z.object(indicatorFields);
export const updateIndicatorBody = z.object({ version, ...indicatorFields, isActive: z.boolean().default(true) });

export const indicatorValuesQuery = z.object({
  from: monthString.optional(),
  to: monthString.optional(),
});

export const recordValueBody = z
  .object({
    month: monthString,
    numerator: z.coerce.number().int().min(0).max(100_000_000),
    denominator: z.coerce.number().int().min(0).max(100_000_000),
    note: optionalText(500),
    // Send when changing a month already entered.
    version: z.number().int().positive().optional(),
  })
  .refine((b) => b.denominator > 0 || b.numerator === 0, { path: ['denominator'], message: 'The denominator cannot be 0 when the numerator is not' });

// ---- Checklists and audits ---------------------------------------------------------------------

export const listChecklistsQuery = paginationQuery.extend({
  isActive: booleanQuery,
  sort: sortQuery(['name']),
});

const checklistFields = {
  name: z.string().trim().min(3, 'Name the checklist').max(120),
  description: optionalText(500),
  items: z.array(z.string().trim().min(3, 'Write the item').max(300)).min(1, 'Add at least one item').max(100),
};

export const createChecklistBody = z.object(checklistFields);
export const updateChecklistBody = z.object({ version, ...checklistFields, isActive: z.boolean().default(true) });

export const listAuditsQuery = paginationQuery.extend({
  checklistId: z.uuid().optional(),
  departmentId: z.uuid().optional(),
  from: isoDay.optional(),
  to: isoDay.optional(),
  sort: sortQuery(['auditDate', 'compliancePct']),
});

export const conductAuditBody = z.object({
  checklistId: z.uuid(),
  departmentId: z.uuid(),
  auditDate: isoDay,
  // One answer per checklist item, in the checklist's order.
  responses: z
    .array(z.object({ itemId: z.uuid(), result: z.enum(AUDIT_RESULTS), note: optionalText(300) }))
    .min(1)
    .max(100),
  note: optionalText(1000),
});

export type ListIncidentsQuery = z.infer<typeof listIncidentsQuery>;
export type ReportIncidentInput = z.infer<typeof reportIncidentBody>;
export type UpdateIncidentInput = z.infer<typeof updateIncidentBody>;
export type CreateCapaInput = z.infer<typeof createCapaBody>;
export type ListIndicatorsQuery = z.infer<typeof listIndicatorsQuery>;
export type CreateIndicatorInput = z.infer<typeof createIndicatorBody>;
export type UpdateIndicatorInput = z.infer<typeof updateIndicatorBody>;
export type IndicatorValuesQuery = z.infer<typeof indicatorValuesQuery>;
export type RecordValueInput = z.infer<typeof recordValueBody>;
export type ListChecklistsQuery = z.infer<typeof listChecklistsQuery>;
export type CreateChecklistInput = z.infer<typeof createChecklistBody>;
export type UpdateChecklistInput = z.infer<typeof updateChecklistBody>;
export type ListAuditsQuery = z.infer<typeof listAuditsQuery>;
export type ConductAuditInput = z.infer<typeof conductAuditBody>;
