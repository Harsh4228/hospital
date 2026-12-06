import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery } from '../../common/pagination.ts';
import { ALL_ITEM_KEYS } from './checklist.ts';

export const SURGERY_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const PRIORITIES = ['ELECTIVE', 'EMERGENCY'] as const;
export const ANAESTHESIA_TYPES = ['GENERAL', 'SPINAL', 'EPIDURAL', 'REGIONAL_BLOCK', 'LOCAL', 'SEDATION'] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const idParams = z.object({ id: z.uuid() });

export const theatreBody = z.object({
  code: z.string().trim().min(1, 'Enter a short code').max(20).toUpperCase(),
  name: z.string().trim().min(2, 'Enter the theatre name').max(80),
  isActive: z.boolean().default(true),
});
export const updateTheatreBody = theatreBody.partial().extend({ version });

export const listTheatresQuery = z.object({ includeInactive: booleanQuery });

// The schedule of one day (hospital time zone), all theatres.
export const scheduleQuery = z.object({ date: z.iso.date('Enter a date as YYYY-MM-DD').optional() });

export const listSurgeriesQuery = paginationQuery.extend({
  status: z.enum(SURGERY_STATUSES).optional(),
  patientId: z.uuid().optional(),
});

export const createSurgeryBody = z.object({
  patientId: z.uuid(),
  admissionId: z.uuid().nullish().transform((v) => v ?? null),
  theatreId: z.uuid(),
  surgeonId: z.uuid(),
  anaesthetistId: z.uuid().nullish().transform((v) => v ?? null),
  procedureName: z.string().trim().min(3, 'Enter the procedure').max(200),
  anaesthesiaType: z.enum(ANAESTHESIA_TYPES).nullish().transform((v) => v ?? null),
  priority: z.enum(PRIORITIES).default('ELECTIVE'),
  plannedStart: z.coerce.date(),
  plannedMinutes: z.coerce.number().int().min(10, 'At least 10 minutes').max(24 * 60, 'At most 24 hours'),
});

export const rescheduleBody = createSurgeryBody.pick({ theatreId: true, plannedStart: true, plannedMinutes: true, surgeonId: true, anaesthetistId: true }).extend({ version });

export const checklistBody = z.object({
  version,
  item: z.string().refine((k) => ALL_ITEM_KEYS.includes(k), 'Unknown checklist item'),
  done: z.boolean(),
});

export const statusBody = z.discriminatedUnion('status', [
  z.object({ status: z.literal('IN_PROGRESS'), version }),
  z.object({ status: z.literal('COMPLETED'), version }),
  z.object({ status: z.literal('CANCELLED'), version, reason: z.string().trim().min(3, 'Give the reason').max(300) }),
]);

export const notesBody = z
  .object({
    version,
    findings: text(4000),
    procedureDone: text(4000),
    implants: text(1000),
    bloodLossMl: z.coerce.number().int().min(0).max(20000).nullish().transform((v) => v ?? null),
    complications: text(2000),
    asaGrade: z.coerce.number().int().min(1).max(6).nullish().transform((v) => v ?? null),
    airway: text(200),
    anaesthesiaDrugs: text(2000),
    anaesthesiaStart: z.coerce.date().nullish().transform((v) => v ?? null),
    anaesthesiaEnd: z.coerce.date().nullish().transform((v) => v ?? null),
  })
  .refine((b) => !b.anaesthesiaStart || !b.anaesthesiaEnd || b.anaesthesiaEnd > b.anaesthesiaStart, { path: ['anaesthesiaEnd'], message: 'End must be after start' });

export const addendumBody = z.object({ note: z.string().trim().min(3, 'Write the addendum').max(4000) });

export type TheatreInput = z.infer<typeof theatreBody>;
export type UpdateTheatreInput = z.infer<typeof updateTheatreBody>;
export type CreateSurgeryInput = z.infer<typeof createSurgeryBody>;
export type RescheduleInput = z.infer<typeof rescheduleBody>;
export type StatusInput = z.infer<typeof statusBody>;
export type NotesInput = z.infer<typeof notesBody>;
export type ListSurgeriesQuery = z.infer<typeof listSurgeriesQuery>;
