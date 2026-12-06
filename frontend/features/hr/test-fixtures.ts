// Test data for the HR feature's tests, shaped like the API's responses.
import type { HrLeaveApplication, HrSalaryStructure } from "./types";

export function structure(overrides: Partial<HrSalaryStructure> = {}): HrSalaryStructure {
  return {
    id: "struct-1",
    staff: { id: "staff-1", name: "Asha Nurse" },
    basicMinor: 3_000_000,
    allowances: [{ name: "HRA", amountMinor: 1_200_000 }],
    deductions: [],
    pfRateBp: 1200,
    esiRateBp: 75,
    version: 3,
    ...overrides,
  };
}

export function leaveApplication(overrides: Partial<HrLeaveApplication> = {}): HrLeaveApplication {
  return {
    id: "leave-1",
    staff: { id: "staff-1", name: "Asha Nurse" },
    leaveType: { id: "lt-1", code: "CL", name: "Casual leave", isPaid: true },
    fromDate: "2026-12-10",
    toDate: "2026-12-11",
    halfDay: false,
    days: 2,
    reason: null,
    status: "PENDING",
    appliedByName: "Asha Nurse",
    decidedByName: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: "2026-12-06T04:30:00Z",
    version: 1,
    ...overrides,
  };
}
