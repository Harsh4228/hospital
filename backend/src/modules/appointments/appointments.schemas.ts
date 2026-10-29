import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const APPOINTMENT_STATUSES = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const;
export const APPOINTMENT_KINDS = ['SCHEDULED', 'WALK_IN'] as const;
export const VISIT_TYPES = ['NEW', 'FOLLOW_UP'] as const;
// Where an appointment can be moved to with POST /appointments/:id/status.
export const STATUS_TARGETS = ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const;

const id = z.uuid();
const day = z.iso.date('Enter a date as YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const idParams = z.object({ id });

export const doctorsQuery = z.object({ date: day, departmentId: id.optional() });

export const slotsQuery = z.object({ doctorId: id, date: day });

export const createAppointmentBody = z
  .object({
    patientId: id,
    doctorId: id,
    date: day,
    time: time.nullish().transform((value) => value ?? null),
    kind: z.enum(APPOINTMENT_KINDS),
    visitType: z.enum(VISIT_TYPES),
    reason: optionalText(300),
    note: optionalText(500),
  })
  .superRefine((input, ctx) => {
    if (input.kind === 'SCHEDULED' && !input.time) ctx.addIssue({ code: 'custom', path: ['time'], message: 'Choose a time' });
    if (input.kind === 'WALK_IN' && input.time) ctx.addIssue({ code: 'custom', path: ['time'], message: 'A walk-in has no time; they join the queue' });
  });

export const listAppointmentsQuery = paginationQuery.extend({
  sort: sortQuery(['startAt', 'tokenNumber']),
  date: day.optional(),
  from: day.optional(),
  to: day.optional(),
  doctorId: id.optional(),
  patientId: id.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
});

export const changeStatusBody = z
  .object({ status: z.enum(STATUS_TARGETS), reason: optionalText(300), version })
  .superRefine((input, ctx) => {
    if (input.status === 'CANCELLED' && !input.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Give the reason' });
  });

export const rescheduleBody = z.object({ doctorId: id.optional(), date: day, time, version });

export type CreateAppointmentInput = z.infer<typeof createAppointmentBody>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuery>;
export type ChangeStatusInput = z.infer<typeof changeStatusBody>;
export type RescheduleInput = z.infer<typeof rescheduleBody>;
