import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema } from '../../common/phone.ts';

export const PASS_STATUSES = ['ISSUED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'EXPIRED'] as const;
export const PASS_KINDS = ['VISITOR', 'ATTENDANT'] as const;
// At most this many live passes (issued or checked in) per patient at once.
export const MAX_ACTIVE_VISITORS = 2;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id: z.uuid() });

// The enquiry counter: one search box for a patient, plus free beds and doctors today.
export const patientLocationQuery = z.object({ patientId: z.uuid() });

export const listPassesQuery = paginationQuery.extend({
  status: z.enum([...PASS_STATUSES, 'ACTIVE']).optional(),
  patientId: z.uuid().optional(),
  kind: z.enum(PASS_KINDS).optional(),
});

export const createPassBody = z.object({
  patientId: z.uuid(),
  kind: z.enum(PASS_KINDS).default('VISITOR'),
  visitorName: z.string().trim().min(2, 'Enter the visitor’s name').max(120),
  relation: optionalText(40),
  visitorPhone: optionalPhoneSchema,
  // How long the pass is good for, from now. Attendant passes default to a day.
  // Omitted: 4 hours for a visitor, 24 for an attendant. A value sent is always kept.
  validHours: z.coerce.number().int().min(1).max(72).optional(),
  note: optionalText(300),
});

export const passActionBody = z.object({ version });

export const cancelPassBody = z.object({ version, reason: z.string().trim().min(3, 'Give the reason').max(300) });

export type ListPassesQuery = z.infer<typeof listPassesQuery>;
export type CreatePassInput = z.infer<typeof createPassBody>;
