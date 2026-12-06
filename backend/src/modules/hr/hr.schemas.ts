import { z } from 'zod';
import { version } from '../../common/optimistic-lock.ts';
import { paginationQuery, sortQuery } from '../../common/pagination.ts';

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const PAYROLL_STATUSES = ['DRAFT', 'FINALISED'] as const;
// Credentials expiring within this many days are flagged.
export const EXPIRY_WARNING_DAYS = 60;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const isoDay = z.iso.date({ error: 'Enter a date as YYYY-MM-DD' });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM');

// "09:30" -> 570 minutes after midnight.
const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 09:30')
  .transform((value) => {
    const [h, m] = value.split(':').map(Number);
    return h! * 60 + m!;
  });

const paise = z.coerce.number().int().min(0).max(1_000_000_000);
const basisPoints = z.coerce.number().int().min(0).max(10_000);

export const idParams = z.object({ id: z.uuid() });
export const staffParams = z.object({ staffId: z.uuid() });

// ---- Shifts and roster -------------------------------------------------------------------------

export const listShiftsQuery = paginationQuery.extend({ sort: sortQuery(['name', 'startMinute']) });

const shiftFields = {
  name: z.string().trim().min(1, 'Enter the shift name').max(40),
  startTime: clockTime,
  // At or before the start: the shift ends the next day.
  endTime: clockTime,
};

export const createShiftBody = z.object(shiftFields);
export const updateShiftBody = z.object({ version, ...shiftFields, isActive: z.boolean() });

export const rosterQuery = z.object({ departmentId: z.uuid(), weekStart: isoDay });

export const saveRosterBody = z.object({
  departmentId: z.uuid(),
  weekStart: isoDay,
  entries: z.array(z.object({ staffId: z.uuid(), shiftId: z.uuid(), dutyDate: isoDay })).max(1000),
});

// ---- Attendance --------------------------------------------------------------------------------

export const markAttendanceBody = z.object({
  staffId: z.uuid(),
  // When the staff member came in or left. Default: now.
  at: z.iso.datetime({ offset: true }).nullish().transform((v) => (v ? new Date(v) : null)),
  note: optionalText(200),
});

export const markSelfBody = z.object({ note: optionalText(200) });

export const attendanceQuery = z.object({ staffId: z.uuid(), month });
export const selfMonthQuery = z.object({ month });

// ---- Leave -------------------------------------------------------------------------------------

const leaveTypeFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code')
    .max(10)
    .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, - or _ only')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, 'Enter the name').max(60),
  yearlyQuota: z.coerce.number().int().min(0).max(365),
  isPaid: z.boolean(),
};

export const createLeaveTypeBody = z.object(leaveTypeFields);
export const updateLeaveTypeBody = z.object({ version, ...leaveTypeFields, isActive: z.boolean() });

export const listLeaveQuery = paginationQuery.extend({
  status: z.enum(LEAVE_STATUSES).optional(),
  staffId: z.uuid().optional(),
  sort: sortQuery(['fromDate', 'createdAt']),
});

export const selfLeaveQuery = paginationQuery.extend({ sort: sortQuery(['fromDate', 'createdAt']) });

export const applyLeaveBody = z
  .object({
    // Left out: the logged-in user's own staff profile. Someone else's needs hr.leave.approve.
    staffId: z.uuid().nullish().transform((v) => v ?? null),
    leaveTypeId: z.uuid(),
    fromDate: isoDay,
    toDate: isoDay,
    halfDay: z.boolean().default(false),
    reason: optionalText(300),
  })
  .refine((b) => b.toDate >= b.fromDate, { path: ['toDate'], message: 'The last day is before the first' })
  .refine((b) => !b.halfDay || b.fromDate === b.toDate, { path: ['halfDay'], message: 'A half day is a single day' })
  .refine((b) => b.fromDate.slice(0, 4) === b.toDate.slice(0, 4), { path: ['toDate'], message: 'Apply for each calendar year separately' });

export const decideLeaveBody = z.object({ version, note: optionalText(300) });
export const cancelLeaveBody = z.object({ version });

export const balanceQuery = z.object({ staffId: z.uuid(), year: z.coerce.number().int().min(2000).max(2100) });
export const selfBalanceQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

// ---- Credentials -------------------------------------------------------------------------------

export const listCredentialsQuery = paginationQuery.extend({
  staffId: z.uuid().optional(),
  // Only those expiring within 60 days, or already expired.
  expiring: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sort: sortQuery(['expiresOn', 'kind']),
});

const credentialFields = {
  kind: z.string().trim().min(2, 'Say what the credential is').max(80),
  number: z.string().trim().min(1, 'Enter the number').max(60),
  authority: z.string().trim().min(2, 'Enter who issued it').max(120),
  issuedOn: isoDay.nullish().transform((v) => v ?? null),
  expiresOn: isoDay.nullish().transform((v) => v ?? null),
};

export const createCredentialBody = z.object({ staffId: z.uuid(), ...credentialFields });
export const updateCredentialBody = z.object({ version, ...credentialFields });

// ---- Payroll -----------------------------------------------------------------------------------

const lineItems = z
  .array(z.object({ name: z.string().trim().min(1, 'Name the line').max(40), amountMinor: paise }))
  .max(20)
  .default([]);

export const salaryStructureBody = z.object({
  // Left out when the staff member has no structure yet.
  version: version.optional(),
  basicMinor: paise,
  allowances: lineItems,
  deductions: lineItems,
  pfRateBp: basisPoints.default(0),
  esiRateBp: basisPoints.default(0),
});

export const listStructuresQuery = paginationQuery.extend({});

export const listRunsQuery = paginationQuery.extend({
  status: z.enum(PAYROLL_STATUSES).optional(),
  sort: sortQuery(['period']),
});

export const createRunBody = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export const runActionBody = z.object({ version });

export type ListShiftsQuery = z.infer<typeof listShiftsQuery>;
export type CreateShiftInput = z.infer<typeof createShiftBody>;
export type UpdateShiftInput = z.infer<typeof updateShiftBody>;
export type RosterQuery = z.infer<typeof rosterQuery>;
export type SaveRosterInput = z.infer<typeof saveRosterBody>;
export type MarkAttendanceInput = z.infer<typeof markAttendanceBody>;
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeBody>;
export type UpdateLeaveTypeInput = z.infer<typeof updateLeaveTypeBody>;
export type ListLeaveQuery = z.infer<typeof listLeaveQuery>;
export type ApplyLeaveInput = z.infer<typeof applyLeaveBody>;
export type ListCredentialsQuery = z.infer<typeof listCredentialsQuery>;
export type CreateCredentialInput = z.infer<typeof createCredentialBody>;
export type UpdateCredentialInput = z.infer<typeof updateCredentialBody>;
export type SalaryStructureInput = z.infer<typeof salaryStructureBody>;
export type ListRunsQuery = z.infer<typeof listRunsQuery>;
export type LineItem = { name: string; amountMinor: number };
