// Test data for the emr feature's tests, shaped like the API's responses.
import type { EmrProblem, EmrSummary } from "./types";

export function problem(overrides: Partial<EmrProblem> = {}): EmrProblem {
  return {
    id: "pr-1",
    patientId: "patient-1",
    title: "Type 2 diabetes",
    icd10Code: "E11.9",
    onsetDate: "2020-01-01",
    status: "ACTIVE",
    resolvedDate: null,
    notes: null,
    enteredInError: false,
    errorReason: null,
    errorAt: null,
    errorByName: null,
    recordedByName: "Dr Rao",
    createdAt: "2026-12-01T04:30:00Z",
    updatedAt: "2026-12-01T04:30:00Z",
    version: 2,
    ...overrides,
  };
}

export function summary(overrides: Partial<EmrSummary> = {}): EmrSummary {
  return {
    patient: { id: "patient-1", mrn: "MRN-000001", fullName: "Asha Rao", gender: "FEMALE", dateOfBirth: "1980-01-01", deceasedAt: null },
    allergies: ["Penicillin"],
    activeProblems: [problem()],
    opdVisits: [{ id: "o1", visitNumber: "OPD-000001", status: "COMPLETED", doctorName: "Dr Rao", startedAt: "2026-12-01T04:30:00Z", completedAt: "2026-12-01T05:00:00Z" }],
    admissions: null,
    labResults: [{ orderId: "l1", orderNumber: "LAB-1", verifiedAt: "2026-12-02T04:30:00Z", testName: "CBC", parameterName: "Hb", value: "9.1", unit: "g/dL", referenceRange: "12-15", flag: "L" }],
    vitals: [],
    ...overrides,
  };
}
