// Test data for the ambulance feature's tests, shaped like the API's responses.
import type { AmbulanceTrip } from "./types";

export function trip(overrides: Partial<AmbulanceTrip> = {}): AmbulanceTrip {
  return {
    id: "trip-1",
    tripNumber: "AMB-2026-000001",
    tripType: "EMERGENCY_PICKUP",
    status: "REQUESTED",
    callerName: "Ravi",
    callerPhone: "9876543210",
    pickupAddress: "12 MG Road",
    dropToHospital: true,
    dropAddress: null,
    patient: { id: "patient-1", mrn: "MRN-000001", fullName: "Asha Rao" },
    patientName: "Asha Rao",
    serviceId: null,
    chargeMinor: 150000,
    vehicle: null,
    driver: null,
    attendant: null,
    requestedAt: "2026-12-06T04:30:00Z",
    dispatchedAt: null,
    pickedAt: null,
    completedAt: null,
    cancelledAt: null,
    cancelReason: null,
    odometerStartKm: null,
    odometerEndKm: null,
    distanceKm: null,
    lastKnownLocation: null,
    locationUpdatedAt: null,
    note: null,
    version: 3,
    ...overrides,
  };
}
