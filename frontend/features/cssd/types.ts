// Matches backend/openapi.yaml: CssdSet, CssdSetDetail, CssdCycle, CssdCycleSet.
import type { Tone } from "@/shared/components/status-pill";

export const SET_STATUSES = ["AVAILABLE", "ISSUED", "DIRTY", "IN_CYCLE", "NEEDS_REPROCESSING"] as const;
export type SetStatus = (typeof SET_STATUSES)[number];

// Every status has a word and a tone. "Needs reprocessing" is a warning on the shelf; it turns
// critical only when the recalled set is still out at a department (it may reach a patient).
export const SET_STATUS: Record<SetStatus, { label: string; tone: Tone }> = {
  AVAILABLE: { label: "Sterile", tone: "success" },
  ISSUED: { label: "Issued", tone: "info" },
  DIRTY: { label: "Returned (dirty)", tone: "neutral" },
  IN_CYCLE: { label: "In cycle", tone: "primary" },
  NEEDS_REPROCESSING: { label: "Needs reprocessing", tone: "warning" },
};

export const METHODS = ["STEAM", "ETO", "PLASMA"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABELS: Record<Method, string> = { STEAM: "Steam", ETO: "Ethylene oxide (ETO)", PLASMA: "Plasma" };

export const INDICATOR_RESULTS = ["PENDING", "PASS", "FAIL"] as const;
export type IndicatorResult = (typeof INDICATOR_RESULTS)[number];
export const INDICATOR: Record<IndicatorResult, { label: string; tone: Tone }> = {
  PENDING: { label: "Pending", tone: "neutral" },
  PASS: { label: "Pass", tone: "success" },
  FAIL: { label: "Fail", tone: "warning" },
};

export const CYCLE_STATUSES = ["IN_PROGRESS", "COMPLETED", "FAILED"] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];
export const CYCLE_STATUS: Record<CycleStatus, { label: string; tone: Tone }> = {
  IN_PROGRESS: { label: "In progress", tone: "primary" },
  COMPLETED: { label: "Completed", tone: "success" },
  FAILED: { label: "Failed, load recalled", tone: "warning" },
};

export interface Ref {
  id: string;
  name: string;
}

export interface SetContentItem {
  name: string;
  quantity: number;
}

export interface CssdSet {
  id: string;
  code: string;
  name: string;
  contents: SetContentItem[];
  department: Ref | null;
  sterileDays: number;
  isActive: boolean;
  status: SetStatus;
  expired: boolean;
  sterileUntil: string | null;
  lastCycle: { id: string; cycleNumber: string } | null;
  issuedTo: Ref | null;
  issuedAt: string | null;
  recalledAt: string | null;
  version: number;
  updatedAt: string;
}

export interface CssdIssue {
  id: string;
  department: Ref;
  cycleNumber: string | null;
  issuedAt: string;
  issuedByName: string | null;
  returnedAt: string | null;
  returnedByName: string | null;
  note: string | null;
}

export interface CssdSetDetail extends CssdSet {
  issues: CssdIssue[];
}

export interface CssdCycleSet {
  id: string;
  code: string;
  name: string;
  status: SetStatus;
  expired: boolean;
  movedOn: boolean;
  issuedTo: Ref | null;
}

export interface CssdCycle {
  id: string;
  cycleNumber: string;
  sterilizerName: string;
  loadNumber: string;
  method: Method;
  status: CycleStatus;
  startedAt: string;
  endedAt: string | null;
  chemicalResult: IndicatorResult;
  biologicalResult: IndicatorResult;
  note: string | null;
  failedAt: string | null;
  sets: CssdCycleSet[];
  recalledAtDepartments: number;
  version: number;
}

export interface SetsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: SetStatus;
  expired?: "true";
  includeInactive?: "true";
}

export interface CyclesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: CycleStatus;
}

// What a set shows on the board: its word, and the tone. A recalled set still out at a
// department is the one patient risk here, so it alone is critical.
export function setState(s: Pick<CssdSet, "status" | "expired" | "issuedTo">): { label: string; tone: Tone } {
  if (s.status === "NEEDS_REPROCESSING" && s.issuedTo) return { label: `Recalled: fetch from ${s.issuedTo.name}`, tone: "critical" };
  if (s.status === "AVAILABLE" && s.expired) return { label: "Expired", tone: "warning" };
  return SET_STATUS[s.status];
}
