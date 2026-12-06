// Test data for the specialty feature's tests, shaped like the API's responses.
import type { Pregnancy } from "./types";

export function pregnancy(overrides: Partial<Pregnancy> = {}): Pregnancy {
  return {
    id: "preg-1",
    patient: { id: "patient-1", mrn: "MRN-000001", fullName: "Asha Rao" },
    lmp: "2026-06-01",
    edd: "2027-03-08",
    eddCorrected: false,
    gravida: 2,
    para: 1,
    living: 1,
    abortions: 0,
    riskFlags: [],
    status: "ONGOING",
    endedOn: null,
    outcomeNote: null,
    note: null,
    gestationToday: { weeks: 26, days: 6, totalDays: 188 },
    visitCount: 0,
    lastVisitDate: null,
    highBpVisits: 0,
    enteredInError: false,
    errorReason: null,
    errorAt: null,
    createdAt: "2026-12-01T04:30:00Z",
    version: 1,
    visits: [],
    ...overrides,
  };
}
