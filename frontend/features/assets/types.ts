// Response types of the assets module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).
import type { Tone } from "@/shared/components/status-pill";

export const CATEGORIES = ["MEDICAL_EQUIPMENT", "IT", "FURNITURE", "VEHICLE", "ELECTRICAL", "OTHER"] as const;
export type AssetCategory = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  MEDICAL_EQUIPMENT: "Medical equipment",
  IT: "IT",
  FURNITURE: "Furniture",
  VEHICLE: "Vehicle",
  ELECTRICAL: "Electrical",
  OTHER: "Other",
};

export const STATUSES = ["IN_USE", "UNDER_MAINTENANCE", "OUT_OF_ORDER", "CONDEMNED"] as const;
export type AssetStatus = (typeof STATUSES)[number];
export const STATUS: Record<AssetStatus, { label: string; tone: Tone }> = {
  IN_USE: { label: "In use", tone: "success" },
  UNDER_MAINTENANCE: { label: "Under maintenance", tone: "info" },
  OUT_OF_ORDER: { label: "Out of order", tone: "warning" },
  CONDEMNED: { label: "Condemned", tone: "neutral" },
};

export type BreakdownStatus = "OPEN" | "ASSIGNED" | "RESOLVED";
export const BREAKDOWN_STATUS: Record<BreakdownStatus, { label: string; tone: Tone }> = {
  OPEN: { label: "Open", tone: "warning" },
  ASSIGNED: { label: "Assigned", tone: "info" },
  RESOLVED: { label: "Resolved", tone: "success" },
};

export interface UserRef {
  id: string;
  name: string | null;
}

export interface Depreciation {
  annualPaise: number;
  accumulatedPaise: number;
  bookValuePaise: number;
  lifeUsed: number;
  fullyDepreciatedOn: string;
}

export interface Asset {
  id: string;
  assetTag: string;
  name: string;
  category: AssetCategory;
  make: string | null;
  model: string | null;
  serialNumber: string | null;
  department: { id: string; name: string | null } | null;
  location: string | null;
  supplier: string | null;
  purchaseDate: string | null;
  costPaise: number;
  salvagePaise: number;
  usefulLifeYears: number | null;
  warrantyEndsOn: string | null;
  amcEndsOn: string | null;
  underWarranty: boolean;
  underAmc: boolean;
  status: AssetStatus;
  condemnedAt: string | null;
  condemnReason: string | null;
  depreciation: Depreciation | null;
  createdAt: string;
  version: number;
}

export interface AssetRef {
  id: string;
  assetTag: string;
  name: string;
  status: AssetStatus;
}

export interface PmSchedule {
  id: string;
  asset: AssetRef;
  title: string;
  frequencyDays: number;
  nextDueOn: string;
  lastDoneOn: string | null;
  checklist: string[];
  isActive: boolean;
  overdue: boolean;
  daysUntilDue: number;
  version: number;
}

export interface PmVisit {
  id: string;
  scheduleId: string;
  doneOn: string;
  results: { item: string; ok: boolean }[];
  vendor: string | null;
  costPaise: number;
  notes: string | null;
  recordedBy: UserRef | null;
  createdAt: string;
}

export interface Breakdown {
  id: string;
  asset: AssetRef;
  description: string;
  status: BreakdownStatus;
  reportedAt: string;
  reportedBy: UserRef;
  assignedTo: string | null;
  assignedAt: string | null;
  resolvedAt: string | null;
  resolvedBy: UserRef | null;
  resolution: string | null;
  vendor: string | null;
  costPaise: number;
  downtimeMinutes: number | null;
  version: number;
}

export interface Calibration {
  id: string;
  calibratedOn: string;
  dueOn: string;
  overdue: boolean;
  agency: string | null;
  certificateNumber: string | null;
  result: "PASS" | "FAIL";
  notes: string | null;
  certificate: { fileName: string; mimeType: string; sizeBytes: number } | null;
  createdAt: string;
}

export interface AssetDetail extends Asset {
  schedules: PmSchedule[];
  visits: PmVisit[];
  breakdowns: Breakdown[];
  calibrations: Calibration[];
}

export interface AssetsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: AssetStatus;
  category?: AssetCategory;
}

export interface BreakdownsQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  status?: BreakdownStatus;
  unresolved?: "true";
}

export interface DueQuery {
  page: number;
  pageSize: number;
  search?: string;
  withinDays?: number;
}
