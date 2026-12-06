// Response types of the appointments module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const APPOINTMENT_STATUSES = ["BOOKED", "CHECKED_IN", "IN_CONSULTATION", "COMPLETED", "NO_SHOW", "CANCELLED"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

// Design system tones: planned = info, needs attention = warning (waiting to be seen),
// with the doctor = primary, done = success, gone or cancelled = neutral.
export const APPOINTMENT_STATUS: Record<AppointmentStatus, { label: string; tone: Tone }> = {
  BOOKED: { label: "Booked", tone: "info" },
  CHECKED_IN: { label: "Waiting", tone: "warning" },
  IN_CONSULTATION: { label: "With doctor", tone: "primary" },
  COMPLETED: { label: "Seen", tone: "success" },
  NO_SHOW: { label: "Did not come", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export type AppointmentKind = "SCHEDULED" | "WALK_IN";
export type VisitType = "NEW" | "FOLLOW_UP";
export const VISIT_TYPE_LABELS: Record<VisitType, string> = { NEW: "New visit", FOLLOW_UP: "Follow-up" };

export const APPOINTMENT_CHANNELS = ["FRONT_DESK", "WALK_IN", "PHONE", "ONLINE", "WHATSAPP"] as const;
export type AppointmentChannel = (typeof APPOINTMENT_CHANNELS)[number];
export const CHANNEL_LABELS: Record<AppointmentChannel, string> = {
  FRONT_DESK: "At the desk",
  WALK_IN: "Walk-in",
  PHONE: "Phone call",
  ONLINE: "Online",
  WHATSAPP: "WhatsApp",
};
export type AppointmentMode = "IN_PERSON" | "TELECONSULT";

// The waiting-room screen (GET /appointments/queue-board).
export interface QueueBoard {
  hospitalName: string;
  date: string;
  updatedAt: string;
  doctors: {
    doctor: { id: string; name: string; specialty: string | null; department: string | null };
    room: string | null;
    now: { tokenNumber: number; name: string; since: string | null } | null;
    next: { tokenNumber: number; name: string }[];
    waiting: number;
  }[];
}

type Person = { id: string; name: string | null };

export interface DoctorDay {
  id: string;
  fullName: string;
  specialty: string | null;
  department: Person | null;
  onLeave: boolean;
  sessions: { start: string; end: string; slotMinutes: number; room: string | null }[];
  slots: number;
  booked: number;
  walkIns: number;
}

export interface Slot {
  time: string;
  startAt: string;
  room: string | null;
  available: boolean;
  taken: boolean;
}

export interface DoctorSlots {
  doctor: DoctorDay;
  date: string;
  slots: Slot[];
}

export interface Appointment {
  id: string;
  patient: { id: string; mrn: string; fullName: string };
  doctor: Person;
  date: string;
  time: string | null;
  startAt: string | null;
  slotMinutes: number | null;
  room: string | null;
  kind: AppointmentKind;
  visitType: VisitType;
  tokenNumber: number;
  status: AppointmentStatus;
  channel: AppointmentChannel;
  mode: AppointmentMode;
  videoLink: string | null;
  remindedAt: string | null;
  reason: string | null;
  note: string | null;
  cancelReason: string | null;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  bookedBy: Person | null;
  createdAt: string;
  version: number;
}

export interface AppointmentsQuery {
  page: number;
  pageSize: number;
  sort?: string;
  date?: string;
  from?: string;
  to?: string;
  doctorId?: string;
  patientId?: string;
  status?: AppointmentStatus;
}

export type StatusTarget = Exclude<AppointmentStatus, "BOOKED">;
