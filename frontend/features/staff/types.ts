// Response types for the staff endpoints. Written to match backend/openapi.yaml.

export const STAFF_TYPES = ["DOCTOR", "NURSE", "TECHNICIAN", "PHARMACIST", "ADMINISTRATIVE", "OTHER"] as const;
export type StaffType = (typeof STAFF_TYPES)[number];

export const STAFF_TYPE_LABELS: Record<StaffType, string> = {
  DOCTOR: "Doctor",
  NURSE: "Nurse",
  TECHNICIAN: "Technician",
  PHARMACIST: "Pharmacist",
  ADMINISTRATIVE: "Administrative",
  OTHER: "Other",
};

export const VISIT_TYPES = ["NEW", "FOLLOW_UP"] as const;
export type VisitType = (typeof VISIT_TYPES)[number];

export const VISIT_TYPE_LABELS: Record<VisitType, string> = { NEW: "New visit", FOLLOW_UP: "Follow-up" };

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export interface StaffMember {
  id: string;
  // Goes up on every save; edits send it back (409 STALE_RECORD if someone saved first).
  version: number;
  fullName: string;
  staffType: StaffType;
  staffCode: string | null;
  designation: string | null;
  departmentId: string | null;
  department: { id: string; name: string | null } | null;
  specialty: string | null;
  qualifications: string | null;
  registrationNumber: string | null;
  // ABDM Healthcare Professional Registry ID, 14 digits.
  hprId: string | null;
  phone: string | null;
  email: string | null;
  userId: string | null;
  joinedOn: string | null;
  isActive: boolean;
}

export interface ScheduleSession {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  room: string | null;
}

export interface StaffProfile extends StaffMember {
  user: { id: string; email: string; fullName: string; roles: string[]; isActive: boolean; version: number } | null;
  fees: { visitType: VisitType; feeMinor: number }[];
  schedule: ScheduleSession[];
  upcomingLeave: { id: string; startDate: string; endDate: string; reason: string | null }[];
}

export interface StaffQuery {
  page: number;
  pageSize: number;
  search?: string;
  staffType?: StaffType;
  isActive?: boolean;
  userId?: string;
  // API sort: "fullName", "-fullName", "staffCode", "staffType" ...
  sort?: string;
}
