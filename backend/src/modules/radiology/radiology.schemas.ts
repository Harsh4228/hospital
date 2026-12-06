import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const MODALITIES = ['XRAY', 'CT', 'MRI', 'USG', 'OTHER'] as const;
export const ORDER_STATUSES = ['ORDERED', 'SCHEDULED', 'PERFORMED', 'REPORTED', 'VERIFIED', 'CANCELLED'] as const;
export const ORDER_SOURCES = ['OPD', 'IPD', 'WALK_IN'] as const;
export const PRIORITIES = ['ROUTINE', 'URGENT', 'STAT'] as const;
// Statuses still on the worklist: not yet released or cancelled.
export const OPEN_STATUSES = ['ORDERED', 'SCHEDULED', 'PERFORMED', 'REPORTED'] as const;

const id = z.uuid();
const day = z.iso.date('Enter a date as YYYY-MM-DD');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id });

export const listOrdersQuery = paginationQuery.extend({
  // OPEN: everything still on the worklist (ordered to reported).
  status: z.enum([...ORDER_STATUSES, 'OPEN']).optional(),
  modality: z.enum(MODALITIES).optional(),
  source: z.enum(ORDER_SOURCES).optional(),
  patientId: id.optional(),
  from: day.optional(),
  to: day.optional(),
  sort: sortQuery(['createdAt', 'scheduledAt', 'accessionNumber', 'priority']),
});

// OPD orders come from the finished visit (OpdVisitCompleted), already charged on its bill, so
// staff place walk-in and inpatient orders here.
export const createOrderBody = z.object({
  patientId: id,
  source: z.enum(['WALK_IN', 'IPD']).default('WALK_IN'),
  // An IMAGING service from the price master.
  serviceId: id,
  // Taken from the service when not sent.
  modality: z.enum(MODALITIES).optional(),
  bodyPart: optionalText(80),
  priority: z.enum(PRIORITIES).default('ROUTINE'),
  clinicalNotes: optionalText(1000),
  orderingDoctorId: id.nullish().transform((v) => v ?? null),
});

export const scheduleBody = z.object({
  version,
  scheduledAt: z.iso.datetime({ offset: true, error: 'Choose the date and time' }),
  room: optionalText(60),
});

export const performBody = z.object({ version, note: optionalText(500) });

export const reportBody = z.object({
  version,
  findings: z.string().trim().min(1, 'Write the findings').max(20_000),
  impression: z.string().trim().min(1, 'Write the impression').max(5_000),
});

export const versionBody = z.object({ version });

export const addendumBody = z.object({
  version,
  text: z.string().trim().min(3, 'Write the addendum').max(5_000),
  reason: optionalText(300),
});

export const cancelBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export type ListOrdersQuery = z.infer<typeof listOrdersQuery>;
export type CreateOrderInput = z.infer<typeof createOrderBody>;
export type ScheduleInput = z.infer<typeof scheduleBody>;
export type PerformInput = z.infer<typeof performBody>;
export type ReportInput = z.infer<typeof reportBody>;
export type AddendumInput = z.infer<typeof addendumBody>;
export type CancelInput = z.infer<typeof cancelBody>;
export type Modality = (typeof MODALITIES)[number];
