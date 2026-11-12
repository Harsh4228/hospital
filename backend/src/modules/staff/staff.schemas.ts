import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { booleanQuery, paginationQuery, sortQuery } from '../../common/pagination.ts';
import { optionalPhoneSchema } from '../../common/phone.ts';

export const STAFF_TYPES = ['DOCTOR', 'NURSE', 'TECHNICIAN', 'PHARMACIST', 'ADMINISTRATIVE', 'OTHER'] as const;
export const VISIT_TYPES = ['NEW', 'FOLLOW_UP'] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), 'Enter a real date');

// "09:30" -> 570 minutes after midnight.
const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 09:30')
  .transform((value) => {
    const [h, m] = value.split(':').map(Number);
    return h! * 60 + m!;
  });

export const listStaffQuery = paginationQuery.extend({
  staffType: z.enum(STAFF_TYPES).optional(),
  departmentId: z.uuid().optional(),
  isActive: booleanQuery,
  // The staff member who uses this login account.
  userId: z.uuid().optional(),
  sort: sortQuery(['fullName', 'staffCode', 'staffType']),
});

// A login account for a staff member: name and phone come from the profile.
export const createAccountBody = z.object({
  email: z
    .email('Enter a valid email address')
    .max(160)
    .transform((value) => value.toLowerCase()),
  roleIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one role')
    .max(10)
    .transform((ids) => [...new Set(ids)]),
  // Left out: the API generates one and returns it once. Same rule as auth's password policy.
  temporaryPassword: z
    .string()
    .min(10, 'Use at least 10 characters')
    .max(128)
    .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'Use at least one letter and one number')
    .optional(),
});

export type CreateAccountInput = z.infer<typeof createAccountBody>;

const profile = {
  fullName: z.string().trim().min(1, 'Enter the full name').max(120),
  staffType: z.enum(STAFF_TYPES),
  staffCode: z
    .string()
    .trim()
    .max(20)
    .regex(/^[A-Za-z0-9_-]*$/, 'Use letters, numbers, - or _ only')
    .nullish()
    .transform((value) => (value ? value.toUpperCase() : null)),
  designation: text(80),
  departmentId: z.uuid().nullish().transform((value) => value ?? null),
  specialty: text(80),
  qualifications: text(200),
  registrationNumber: text(40),
  // ABDM Healthcare Professional Registry ID: 14 digits, typed with or without dashes.
  hprId: z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s-]/g, ''))
    .refine((value) => value === '' || /^\d{14}$/.test(value), 'An HPR ID is 14 digits, like 71-1234-5678-9012')
    .nullish()
    .transform((value) => value || null),
  phone: optionalPhoneSchema,
  email: z
    .email()
    .max(160)
    .nullish()
    .transform((value) => value || null),
  userId: z.uuid().nullish().transform((value) => value ?? null),
  joinedOn: isoDate.nullish().transform((value) => value ?? null),
};

export const createStaffBody = z.object(profile);

export const updateStaffBody = z.object({
  fullName: profile.fullName.optional(),
  staffType: profile.staffType.optional(),
  staffCode: profile.staffCode.optional(),
  designation: profile.designation.optional(),
  departmentId: profile.departmentId.optional(),
  specialty: profile.specialty.optional(),
  qualifications: profile.qualifications.optional(),
  registrationNumber: profile.registrationNumber.optional(),
  hprId: profile.hprId.optional(),
  phone: profile.phone.optional(),
  email: profile.email.optional(),
  userId: profile.userId.optional(),
  joinedOn: profile.joinedOn.optional(),
  isActive: z.boolean().optional(),
  version,
});

export type ListStaffQuery = z.infer<typeof listStaffQuery>;
export type CreateStaffInput = z.infer<typeof createStaffBody>;
export type UpdateStaffInput = z.infer<typeof updateStaffBody>;

export const feesBody = z
  .object({
    fees: z
      .array(
        z.object({
          visitType: z.enum(VISIT_TYPES),
          // Paise.
          feeMinor: z.number().int().min(0).max(10_000_000),
        }),
      )
      .max(VISIT_TYPES.length),
    // The staff profile version; fees and schedule changes bump it too.
    version,
  })
  .refine((v) => new Set(v.fees.map((f) => f.visitType)).size === v.fees.length, { message: 'Each visit type can have one fee', path: ['fees'] });

export type FeesInput = z.infer<typeof feesBody>;

export const scheduleBody = z
  .object({
    sessions: z
      .array(
        z
          .object({
            dayOfWeek: z.number().int().min(0).max(6),
            startTime: clockTime,
            endTime: clockTime,
            slotMinutes: z.number().int().min(5).max(120),
            room: text(40),
          })
          .refine((s) => s.endTime > s.startTime, { message: 'End time must be after start time', path: ['endTime'] })
          .refine((s) => s.endTime - s.startTime >= s.slotMinutes, { message: 'The session is shorter than one slot', path: ['slotMinutes'] }),
      )
      .max(28),
    version,
  })
  .superRefine((v, ctx) => {
    v.sessions.forEach((a, i) => {
      v.sessions.forEach((b, j) => {
        if (j > i && a.dayOfWeek === b.dayOfWeek && a.startTime < b.endTime && b.startTime < a.endTime) {
          ctx.addIssue({ code: 'custom', path: ['sessions', j, 'startTime'], message: 'Overlaps another session on the same day' });
        }
      });
    });
  });

export type ScheduleInput = z.infer<typeof scheduleBody>;

export const leaveBody = z
  .object({
    startDate: isoDate,
    endDate: isoDate,
    reason: text(200),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'The last day cannot be before the first day', path: ['endDate'] });

export type LeaveInput = z.infer<typeof leaveBody>;

export const staffParams = z.object({ id: z.uuid('Invalid staff id') });
export const leaveParams = z.object({ id: z.uuid(), leaveId: z.uuid() });
