import { z } from "zod";
import { parseMoneyToMinor } from "@/shared/lib/format";
import type { ApplyLeaveBody, CredentialBody, LeaveTypeBody, ShiftBody, StructureBody } from "../api/hr-api";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, for example 09:30");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date");
const optionalDay = z
  .string()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter the date")
  .transform((v) => v || null);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const money = z
  .string()
  .trim()
  .refine((v) => parseMoneyToMinor(v) !== null, "Enter an amount, e.g. 25000 or 25000.50")
  .transform((v) => parseMoneyToMinor(v)!);

// "12" or "0.75" percent -> basis points (1200, 75).
const percent = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100), "Enter a percentage from 0 to 100")
  .transform((v) => (v === "" ? 0 : Math.round(Number(v) * 100)));

// ---- Shift ----

export const shiftSchema = z
  .object({ name: z.string().trim().min(1, "Enter the shift name").max(40), startTime: clock, endTime: clock })
  .refine((v) => v.startTime !== v.endTime, { path: ["endTime"], message: "A shift cannot start and end at the same time" });

export type ShiftFormValues = z.output<typeof shiftSchema>;
export const shiftToBody = (v: ShiftFormValues): ShiftBody => v;

// ---- Leave type ----

export const leaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a code")
    .max(10)
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only")
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, "Enter the name").max(60),
  yearlyQuota: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number of days")
    .transform(Number)
    .refine((n) => n <= 365, "At most 365 days"),
  isPaid: z.boolean(),
});

export type LeaveTypeFormInput = z.input<typeof leaveTypeSchema>;
export type LeaveTypeFormValues = z.output<typeof leaveTypeSchema>;
export const leaveTypeToBody = (v: LeaveTypeFormValues): LeaveTypeBody => v;

// ---- Leave application ----

export const applyLeaveSchema = z
  .object({
    leaveTypeId: z.string().min(1, "Choose the leave type"),
    fromDate: day,
    toDate: day,
    halfDay: z.boolean(),
    reason: optional(300),
  })
  .refine((v) => v.toDate >= v.fromDate, { path: ["toDate"], message: "The last day is before the first" })
  .refine((v) => !v.halfDay || v.fromDate === v.toDate, { path: ["halfDay"], message: "A half day is a single day" })
  .refine((v) => v.fromDate.slice(0, 4) === v.toDate.slice(0, 4), { path: ["toDate"], message: "Apply for each calendar year separately" });

export type ApplyLeaveFormInput = z.input<typeof applyLeaveSchema>;
export type ApplyLeaveFormValues = z.output<typeof applyLeaveSchema>;
export const applyLeaveToBody = (v: ApplyLeaveFormValues): ApplyLeaveBody => ({ ...v, staffId: null });

// ---- Credential ----

export const credentialSchema = z
  .object({
    staffId: z.string().min(1, "Choose the staff member"),
    kind: z.string().trim().min(2, "Say what the credential is").max(80),
    number: z.string().trim().min(1, "Enter the number").max(60),
    authority: z.string().trim().min(2, "Enter who issued it").max(120),
    issuedOn: optionalDay,
    expiresOn: optionalDay,
  })
  .refine((v) => !v.issuedOn || !v.expiresOn || v.expiresOn >= v.issuedOn, { path: ["expiresOn"], message: "The expiry is before the issue date" });

export type CredentialFormInput = z.input<typeof credentialSchema>;
export type CredentialFormValues = z.output<typeof credentialSchema>;
export const credentialToBody = (v: CredentialFormValues): CredentialBody & { staffId: string } => v;

// ---- Salary structure ----

const line = z.object({ name: z.string().trim().min(1, "Name the line").max(40), amount: money });

export const structureSchema = z.object({
  staffId: z.string().min(1, "Choose the staff member"),
  basic: money,
  allowances: z.array(line).max(20),
  deductions: z.array(line).max(20),
  pfPercent: percent,
  esiPercent: percent,
});

export type StructureFormInput = z.input<typeof structureSchema>;
export type StructureFormValues = z.output<typeof structureSchema>;
export const structureToBody = (v: StructureFormValues, version?: number): StructureBody => ({
  version,
  basicMinor: v.basic,
  allowances: v.allowances.map((a) => ({ name: a.name, amountMinor: a.amount })),
  deductions: v.deductions.map((d) => ({ name: d.name, amountMinor: d.amount })),
  pfRateBp: v.pfPercent,
  esiRateBp: v.esiPercent,
});

// ---- Payroll run ----

export const runSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month") });
export type RunFormValues = z.output<typeof runSchema>;
export const runToBody = (v: RunFormValues) => ({ year: Number(v.month.slice(0, 4)), month: Number(v.month.slice(5, 7)) });
