// Response types of the HR API, matching backend/openapi.yaml (HR tag). Money is paise.

export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type PayrollStatus = "DRAFT" | "FINALISED";
export type CredentialStatus = "VALID" | "EXPIRING" | "EXPIRED" | "NO_EXPIRY";
export type DayStatus = "PRESENT" | "HALF_DAY" | "ABSENT" | "LEAVE" | "OFF";

export interface NamedRef {
  id: string;
  name: string | null;
}

export interface HrShift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  isActive: boolean;
  version: number;
}

export interface HrRoster {
  departmentId: string;
  weekStart: string;
  weekEnd: string;
  entries: { id: string; staffId: string; staffName: string | null; shiftId: string; shiftName: string; dutyDate: string }[];
  warnings: { staffId: string; staffName: string | null; message: string }[];
}

export interface HrAttendance {
  id: string;
  staffId: string;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  source: "SELF" | "HR";
  note: string | null;
  version: number;
}

export interface HrMonthAttendance {
  staffId: string;
  staffName: string | null;
  month: string;
  days: { date: string; status: DayStatus; shifts: string[]; attendance: HrAttendance | null; leaveType: string | null }[];
  summary: { present: number; halfDay: number; absent: number; onLeave: number; off: number };
}

export interface HrLeaveType {
  id: string;
  code: string;
  name: string;
  yearlyQuota: number;
  isPaid: boolean;
  isActive: boolean;
  version: number;
}

export interface HrLeaveApplication {
  id: string;
  staff: NamedRef;
  leaveType: { id: string; code: string; name: string; isPaid: boolean };
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  appliedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  version: number;
}

export interface HrLeaveBalance {
  staffId: string;
  year: number;
  balances: { leaveType: HrLeaveType; quota: number; used: number; pending: number; remaining: number | null }[];
}

export interface HrCredential {
  id: string;
  staff: NamedRef;
  kind: string;
  number: string;
  authority: string;
  issuedOn: string | null;
  expiresOn: string | null;
  status: CredentialStatus;
  document: { fileName: string | null; mimeType: string | null; sizeBytes: number | null } | null;
  version: number;
}

export interface HrLineItem {
  name: string;
  amountMinor: number;
}

export interface HrSalaryStructure {
  id: string;
  staff: NamedRef;
  basicMinor: number;
  allowances: HrLineItem[];
  deductions: HrLineItem[];
  pfRateBp: number;
  esiRateBp: number;
  version: number;
}

export interface HrPayrollRun {
  id: string;
  runNumber: string;
  year: number;
  month: number;
  status: PayrollStatus;
  grossMinor: number;
  netMinor: number;
  finalisedAt: string | null;
  version: number;
}

export interface HrPayslip {
  id: string;
  runId: string;
  staffId: string;
  staffName: string;
  daysInMonth: number;
  absentDays: number;
  unpaidLeaveDays: number;
  payableDays: number;
  earnings: HrLineItem[];
  deductions: HrLineItem[];
  grossMinor: number;
  totalDeductionsMinor: number;
  netMinor: number;
}

export interface HrPayrollRunDetail extends HrPayrollRun {
  payslips: HrPayslip[];
}

export interface HrPayslipDetail extends HrPayslip {
  run: HrPayrollRun;
}

export interface LeaveQuery {
  page: number;
  pageSize: number;
  status?: LeaveStatus;
  sort?: string;
}

export interface CredentialsQuery {
  page: number;
  pageSize: number;
  search?: string;
  expiring?: "true";
  sort?: string;
}

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" };
export const LEAVE_STATUS_TONES = { PENDING: "warning", APPROVED: "success", REJECTED: "critical", CANCELLED: "neutral" } as const;
export const CREDENTIAL_LABELS: Record<CredentialStatus, string> = { VALID: "Valid", EXPIRING: "Expiring soon", EXPIRED: "Expired", NO_EXPIRY: "No expiry" };
export const CREDENTIAL_TONES = { VALID: "success", EXPIRING: "warning", EXPIRED: "critical", NO_EXPIRY: "neutral" } as const;
export const DAY_LABELS: Record<DayStatus, string> = { PRESENT: "Present", HALF_DAY: "Half day", ABSENT: "Absent", LEAVE: "On leave", OFF: "Off" };
export const DAY_TONES = { PRESENT: "success", HALF_DAY: "warning", ABSENT: "critical", LEAVE: "info", OFF: "neutral" } as const;
export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
