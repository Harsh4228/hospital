// Response types of the housekeeping module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const CLEANING_TYPES = ["ROUTINE", "DISCHARGE", "SPILL", "ISOLATION"] as const;
export type CleaningType = (typeof CLEANING_TYPES)[number];
export const CLEANING_TYPE_LABELS: Record<CleaningType, string> = {
  ROUTINE: "Routine",
  DISCHARGE: "Discharge (terminal)",
  SPILL: "Spill",
  ISOLATION: "Isolation",
};

export const PRIORITIES = ["ROUTINE", "URGENT", "EMERGENCY"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY: Record<Priority, { label: string; tone: Tone }> = {
  ROUTINE: { label: "Routine", tone: "neutral" },
  URGENT: { label: "Urgent", tone: "warning" },
  EMERGENCY: { label: "Emergency", tone: "critical" },
};

export type HousekeepingStatus = "OPEN" | "ASSIGNED" | "IN_PROGRESS" | "DONE" | "VERIFIED" | "CANCELLED";
export const STATUS: Record<HousekeepingStatus, { label: string; tone: Tone }> = {
  OPEN: { label: "Open", tone: "warning" },
  ASSIGNED: { label: "Assigned", tone: "info" },
  IN_PROGRESS: { label: "In progress", tone: "primary" },
  DONE: { label: "Done, to verify", tone: "info" },
  VERIFIED: { label: "Verified", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export interface HousekeepingRequest {
  id: string;
  cleaningType: CleaningType;
  priority: Priority;
  status: HousekeepingStatus;
  bed: { id: string; code: string } | null;
  area: string;
  note: string | null;
  admissionId: string | null;
  checklist: { item: string; done: boolean }[];
  assignedStaff: { id: string; name: string | null } | null;
  assignedAt: string | null;
  startedAt: string | null;
  doneAt: string | null;
  doneNote: string | null;
  verifiedAt: string | null;
  verifiedByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  requestedByName: string | null;
  createdAt: string;
  turnaroundMinutes: number | null;
  version: number;
}

export type BoardRequest = HousekeepingRequest & { waitingMinutes: number };

export interface HousekeepingBoard {
  areas: { area: string; requests: BoardRequest[] }[];
  counts: { open: number; assigned: number; inProgress: number; done: number };
  turnaround: { verifiedLast7Days: number; averageMinutes: number | null };
}

export interface HousekeepingChecklist {
  cleaningType: CleaningType;
  items: string[];
  isDefault: boolean;
  version: number | null;
}

export interface RequestsQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: HousekeepingStatus;
  cleaningType?: CleaningType;
  sort?: string;
}

// "1 h 05 min" / "25 min".
export function formatMinutes(minutes: number | null) {
  if (minutes === null) return "—";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}
