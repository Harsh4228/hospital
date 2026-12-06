// Test data for the quality feature's tests, shaped like the API's responses.
import type { Incident, QualityIndicator } from "./types";

export function incident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: "inc-1",
    incidentNumber: "INC-2026-000001",
    type: "FALL",
    severity: "MILD",
    occurredAt: "2026-12-06T04:00:00Z",
    location: "Ward 3",
    patient: null,
    description: "Patient slipped in the bathroom",
    anonymous: false,
    reportedByName: "Meena Nurse",
    status: "REPORTED",
    rcaNotes: null,
    closedAt: null,
    closureNote: null,
    capas: [],
    createdAt: "2026-12-06T04:10:00Z",
    version: 1,
    ...overrides,
  };
}

export function indicator(overrides: Partial<QualityIndicator> = {}): QualityIndicator {
  return {
    id: "ind-1",
    code: "HH",
    name: "Hand hygiene compliance",
    numeratorDefinition: "Opportunities complied with",
    denominatorDefinition: "Opportunities observed",
    multiplier: 100,
    unit: "%",
    target: 90,
    direction: "HIGHER_BETTER",
    frequency: "MONTHLY",
    isActive: true,
    latest: null,
    version: 1,
    ...overrides,
  };
}
