// Test data for the insurance feature's tests, shaped like the API's responses.
import type { InsuranceClaim } from "./types";

export function claim(overrides: Partial<InsuranceClaim> = {}): InsuranceClaim {
  return {
    id: "clm-1",
    claimNumber: "CLM-2026-000001",
    patient: { id: "p1", mrn: "MRN-1", fullName: "Asha Rao" },
    policy: { id: "pol-1", policyNumberLast4: "4321", insurer: { id: "i1", name: "Star Health", code: "STAR", kind: "INSURER" }, tpa: null, sumInsuredMinor: 50_000_000 },
    preauth: null,
    billId: "bill-1",
    billNumber: "B-2026-000010",
    billTotalMinor: 12_000_000,
    claimedMinor: 10_000_000,
    status: "SUBMITTED",
    submittedAt: "2026-11-26T05:00:00Z",
    ageDays: 10,
    queryNote: null,
    settledMinor: null,
    tdsMinor: null,
    disallowedMinor: null,
    disallowanceReason: null,
    settledOn: null,
    settlementReference: null,
    rejectionReason: null,
    closedAt: null,
    documents: [],
    version: 3,
    ...overrides,
  };
}
