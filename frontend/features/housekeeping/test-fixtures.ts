// Test data for the housekeeping feature's tests, shaped like the API's responses.
import type { HousekeepingRequest } from "./types";

export function cleaningRequest(overrides: Partial<HousekeepingRequest> = {}): HousekeepingRequest {
  return {
    id: "hk-1",
    cleaningType: "DISCHARGE",
    priority: "URGENT",
    status: "OPEN",
    bed: { id: "bed-1", code: "W1-01" },
    area: "General ward",
    note: null,
    admissionId: null,
    checklist: [
      { item: "Strip linen", done: false },
      { item: "Mop floor", done: false },
    ],
    assignedStaff: null,
    assignedAt: null,
    startedAt: null,
    doneAt: null,
    doneNote: null,
    verifiedAt: null,
    verifiedByName: null,
    cancelledAt: null,
    cancelReason: null,
    requestedByName: "Nurse Asha",
    createdAt: "2026-12-06T05:00:00Z",
    turnaroundMinutes: null,
    version: 1,
    ...overrides,
  };
}
