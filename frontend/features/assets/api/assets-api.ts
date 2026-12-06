import { apiRequest, apiUrl, type Page } from "@/shared/lib/api-client";
import type { Asset, AssetCategory, AssetDetail, AssetsQuery, Breakdown, BreakdownsQuery, Calibration, DueQuery, PmSchedule } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface AssetBody {
  name: string;
  category: AssetCategory;
  make: string | null;
  model: string | null;
  serialNumber: string | null;
  departmentId: string | null;
  location: string | null;
  supplier: string | null;
  purchaseDate: string | null;
  costPaise: number;
  salvagePaise: number;
  usefulLifeYears: number | null;
  warrantyEndsOn: string | null;
  amcEndsOn: string | null;
}

export interface ScheduleBody {
  title: string;
  frequencyDays: number;
  nextDueOn: string;
  checklist: string[];
}

export interface VisitBody {
  version: number;
  doneOn: string;
  results: { item: string; ok: boolean }[];
  vendor: string | null;
  costPaise: number;
  notes: string | null;
}

export interface ResolveBody {
  version: number;
  resolution: string;
  vendor: string | null;
  costPaise: number;
}

export interface CalibrationBody {
  calibratedOn: string;
  dueOn: string;
  agency: string | null;
  certificateNumber: string | null;
  result: "PASS" | "FAIL";
  notes: string | null;
}

export const assetsApi = {
  list: (query: AssetsQuery) => apiRequest<Page<Asset>>("/assets", { query: { ...query } }),
  get: (id: string) => apiRequest<{ data: AssetDetail }>(`/assets/${id}`).then(unwrap),
  create: (body: AssetBody, idempotencyKey?: string) => apiRequest<{ data: Asset }>("/assets", { method: "POST", body, idempotencyKey }).then(unwrap),
  condemn: (id: string, version: number, reason: string) =>
    apiRequest<{ data: Asset }>(`/assets/${id}/condemn`, { method: "POST", body: { version, reason } }).then(unwrap),

  listDue: (query: DueQuery) => apiRequest<Page<PmSchedule>>("/assets/maintenance-due", { query: { ...query } }),
  createSchedule: (assetId: string, body: ScheduleBody, idempotencyKey?: string) =>
    apiRequest<{ data: PmSchedule }>(`/assets/${assetId}/pm-schedules`, { method: "POST", body, idempotencyKey }).then(unwrap),
  recordVisit: (scheduleId: string, body: VisitBody, idempotencyKey?: string) =>
    apiRequest<{ data: PmSchedule }>(`/assets/pm-schedules/${scheduleId}/visits`, { method: "POST", body, idempotencyKey }).then(unwrap),

  listBreakdowns: (query: BreakdownsQuery) => apiRequest<Page<Breakdown>>("/assets/breakdowns", { query: { ...query } }),
  reportBreakdown: (body: { assetId: string; description: string }, idempotencyKey?: string) =>
    apiRequest<{ data: Breakdown }>("/assets/breakdowns", { method: "POST", body, idempotencyKey }).then(unwrap),
  assignBreakdown: (id: string, version: number, assignedTo: string) =>
    apiRequest<{ data: Breakdown }>(`/assets/breakdowns/${id}/assign`, { method: "POST", body: { version, assignedTo } }).then(unwrap),
  resolveBreakdown: (id: string, body: ResolveBody) => apiRequest<{ data: Breakdown }>(`/assets/breakdowns/${id}/resolve`, { method: "POST", body }).then(unwrap),

  recordCalibration: (assetId: string, body: CalibrationBody, file: File | null, idempotencyKey?: string) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(body)) if (value !== null) form.set(key, String(value));
    if (file) form.set("file", file);
    return apiRequest<{ data: Calibration }>(`/assets/${assetId}/calibrations`, { method: "POST", body: form, idempotencyKey }).then(unwrap);
  },
  // Opened by the browser in a new tab, so it is a URL rather than a request.
  certificateUrl: (assetId: string, calibrationId: string) => apiUrl(`/assets/${assetId}/calibrations/${calibrationId}/certificate`),
};
