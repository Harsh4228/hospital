// Test data for the blood bank feature's tests, shaped like the API's responses.
import type { BloodDonor, BloodRequest, BloodUnit } from "./types";

export function unit(overrides: Partial<BloodUnit> = {}): BloodUnit {
  return {
    id: "unit-1",
    bagNumber: "BAG-2026-000001",
    donationId: "don-1",
    component: "PRBC",
    bloodGroup: "O_NEG",
    volumeMl: 280,
    collectedAt: "2026-11-20T04:30:00Z",
    expiresAt: "2027-01-01T04:30:00Z",
    status: "AVAILABLE",
    expired: false,
    nearExpiry: false,
    issuedAt: null,
    issuedToPatientId: null,
    requestId: null,
    discardedAt: null,
    discardReason: null,
    version: 2,
    ...overrides,
  };
}

export function donor(overrides: Partial<BloodDonor> = {}): BloodDonor {
  return {
    id: "donor-1",
    donorNumber: "BD-000001",
    fullName: "Ravi Kumar",
    phone: "9876543210",
    gender: "MALE",
    bloodGroup: "O_NEG",
    dateOfBirth: "1990-01-01",
    lastDonationAt: null,
    deferredUntil: null,
    deferralReason: null,
    isActive: true,
    eligibility: { eligible: true, reason: null, nextEligibleOn: null },
    createdAt: "2026-11-01T04:30:00Z",
    version: 1,
    ...overrides,
  };
}

export function bloodRequest(overrides: Partial<BloodRequest> = {}): BloodRequest {
  return {
    id: "req-1",
    requestNumber: "BR-2026-000001",
    patient: { id: "patient-1", mrn: "MRN-000001", fullName: "Asha Rao" },
    bloodGroup: "A_POS",
    component: "PRBC",
    unitsRequested: 2,
    unitsIssued: 0,
    urgency: "URGENT",
    status: "OPEN",
    indication: "Hb 6.2",
    requiredBy: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: "2026-12-06T04:30:00Z",
    crossmatches: [],
    issuedUnits: [],
    reactions: [],
    version: 3,
    ...overrides,
  };
}
