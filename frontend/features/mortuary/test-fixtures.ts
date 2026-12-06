// Test data for the mortuary feature's tests, shaped like the API's responses.
import type { MortuaryCase, MortuaryChamber } from "./types";

export function chamber(overrides: Partial<MortuaryChamber> = {}): MortuaryChamber {
  return { id: "ch-1", code: "CH-01", status: "FREE", note: null, occupant: null, version: 1, ...overrides };
}

export function mortuaryCase(overrides: Partial<MortuaryCase> = {}): MortuaryCase {
  return {
    id: "case-1",
    caseNumber: "MRT-2026-000001",
    patient: { id: "patient-1", mrn: "MRN-000001", fullName: "Asha Rao" },
    unknownDescription: null,
    displayName: "Asha Rao",
    timeOfDeath: "2026-12-01T05:00:00Z",
    causeOfDeath: null,
    source: "IPD_DEATH",
    isMlc: false,
    policeStation: null,
    firNumber: null,
    emergencyCaseId: null,
    chamber: { id: "ch-1", code: "CH-01" },
    admittedAt: "2026-12-01T06:00:00Z",
    daysInStorage: 2,
    status: "IN_STORAGE",
    postMortemRequested: false,
    postMortemDone: false,
    release: null,
    certificate: null,
    version: 3,
    ...overrides,
  };
}
