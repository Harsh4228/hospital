// Test data for the crm feature's tests, shaped like the API's responses.
import type { CrmComplaint, CrmLead } from "./types";

export function lead(overrides: Partial<CrmLead> = {}): CrmLead {
  return {
    id: "lead-1",
    fullName: "Ravi Kumar",
    phone: "9876543210",
    source: "PHONE",
    interest: "Knee replacement",
    department: null,
    campaign: null,
    referralSource: null,
    status: "NEW",
    lostReason: null,
    owner: { id: "u1", name: "Priya Desk" },
    nextFollowUpOn: null,
    patientId: null,
    convertedAt: null,
    note: null,
    openTasks: 0,
    createdAt: "2026-12-06T04:30:00Z",
    version: 1,
    ...overrides,
  };
}

export function complaint(overrides: Partial<CrmComplaint> = {}): CrmComplaint {
  return {
    id: "c-1",
    patient: null,
    complainantName: "Asha Rao",
    complainantPhone: null,
    category: "BILLING",
    severity: "HIGH",
    description: "Charged twice for the X-ray",
    assignedTo: null,
    status: "OPEN",
    resolution: null,
    resolvedAt: null,
    closedAt: null,
    dueBy: "2026-12-07T04:30:00Z",
    overdue: false,
    tatHours: null,
    createdAt: "2026-12-06T04:30:00Z",
    version: 1,
    ...overrides,
  };
}
