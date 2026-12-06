// Test data for the appointments feature's tests, shaped like the API's responses.
import type { Appointment, DoctorDay, DoctorSlots } from "./types";

export function doctorDay(overrides: Partial<DoctorDay> = {}): DoctorDay {
  return {
    id: "doc-1",
    fullName: "Dr Meera Iyer",
    specialty: "General medicine",
    department: { id: "dept-1", name: "General medicine" },
    onLeave: false,
    sessions: [{ start: "09:00", end: "10:00", slotMinutes: 15, room: "OPD 2" }],
    slots: 4,
    booked: 1,
    walkIns: 0,
    ...overrides,
  };
}

export function doctorSlots(overrides: Partial<DoctorSlots> = {}): DoctorSlots {
  return {
    doctor: doctorDay(),
    date: "2026-11-02",
    slots: [
      { time: "09:00", startAt: "2026-11-02T03:30:00Z", room: "OPD 2", available: false, taken: true },
      { time: "09:15", startAt: "2026-11-02T03:45:00Z", room: "OPD 2", available: true, taken: false },
      { time: "09:30", startAt: "2026-11-02T04:00:00Z", room: "OPD 2", available: true, taken: false },
    ],
    ...overrides,
  };
}

export function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: "appt-1",
    patient: { id: "patient-1", mrn: "MRN-2026-000001", fullName: "Asha Rao" },
    doctor: { id: "doc-1", name: "Dr Meera Iyer" },
    date: "2026-11-02",
    time: "09:15",
    startAt: "2026-11-02T03:45:00Z",
    slotMinutes: 15,
    room: "OPD 2",
    kind: "SCHEDULED",
    visitType: "NEW",
    tokenNumber: 2,
    status: "BOOKED",
    channel: "FRONT_DESK",
    mode: "IN_PERSON",
    videoLink: null,
    remindedAt: null,
    reason: "Fever for 3 days",
    note: null,
    cancelReason: null,
    checkedInAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    bookedBy: { id: "user-1", name: "Ravi Kumar" },
    createdAt: "2026-10-30T04:00:00Z",
    version: 1,
    ...overrides,
  };
}
