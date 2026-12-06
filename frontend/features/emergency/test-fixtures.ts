import type { EmergencyCaseDetail, EmergencyNote, NurseTasks } from "./types";

export function emergencyNote(overrides: Partial<EmergencyNote> = {}): EmergencyNote {
  return {
    id: "note-1",
    caseId: "case-1",
    version: 1,
    note: "BP 90/60, IV fluids started",
    authorId: "user-1",
    authorName: "Dr Meera Iyer",
    createdAt: "2026-11-12T04:10:00.000Z",
    isEnteredInError: false,
    errorReason: null,
    errorMarkedByName: null,
    errorMarkedAt: null,
    ...overrides,
  };
}

export function emergencyCase(overrides: Partial<EmergencyCaseDetail> = {}): EmergencyCaseDetail {
  return {
    id: "case-1",
    caseNumber: "ER-000123",
    version: 2,
    patientId: "patient-1",
    patientName: "Unknown ER-000123",
    mrn: "MRN-000777",
    detailsIncomplete: true,
    arrivalTime: "2026-11-12T04:00:00.000Z",
    triageLevel: 2,
    triageName: "Very urgent",
    targetMinutes: 10,
    waitMinutes: 25,
    overdue: true,
    overdueText: "Past target by 15 min",
    chiefComplaint: "Road accident, unconscious",
    assignedDoctorId: null,
    assignedDoctorName: null,
    status: "WAITING",
    treatmentStartedAt: null,
    disposition: null,
    dischargedAt: null,
    admissionId: null,
    isMlc: false,
    triageNotes: null,
    triagedAt: "2026-11-12T04:02:00.000Z",
    triagedByName: "Nurse Priya",
    dispositionNotes: null,
    notes: [emergencyNote()],
    ...overrides,
  };
}

export const nurseTasks: NurseTasks = {
  shift: "MORNING",
  shiftLabel: "Morning",
  date: "2026-11-12",
  shiftStart: "2026-11-12T02:30:00.000Z",
  shiftEnd: "2026-11-12T08:30:00.000Z",
  wards: [{ id: "ward-1", name: "General ward" }],
  groups: [
    {
      wardId: "ward-1",
      wardName: "General ward",
      patients: [
        {
          wardId: "ward-1",
          wardName: "General ward",
          admissionId: "adm-1",
          admissionNumber: "IPD-0001",
          patientId: "patient-2",
          patientName: "Ravi Kumar",
          mrn: "MRN-000124",
          bedCode: "GW-01",
          doses: [{ orderId: "ord-1", medicine: "Ceftriaxone", dose: "1 g", route: "IV", frequency: "BD", dueTime: "2026-11-12T03:30:00.000Z", state: "OVERDUE" }],
          unscheduled: [],
          vitals: { lastRecordedAt: null, intervalHours: 4, due: [{ dueTime: "2026-11-12T02:30:00.000Z", state: "DUE" }] },
        },
      ],
    },
  ],
};
