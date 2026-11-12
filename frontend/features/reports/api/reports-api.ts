import { apiRequest, apiUrl, ensureSession } from "@/shared/lib/api-client";
import type { BedOccupancyReport, DailySummaryReport, DateRange, PendingDuesPage, PendingDuesQuery, PharmacyReport, ReportKey, RevenueReport } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

type ExportQuery = Record<string, string | undefined>;

function exportUrl(report: ReportKey, query: ExportQuery = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const qs = params.toString();
  return apiUrl(`/reports/${report}/export${qs ? `?${qs}` : ""}`);
}

export const reportsApi = {
  getDailySummary: (date: string) => apiRequest<{ data: DailySummaryReport }>("/reports/daily-summary", { query: { date } }).then(unwrap),
  getRevenue: (range: DateRange) => apiRequest<{ data: RevenueReport }>("/reports/revenue", { query: { ...range } }).then(unwrap),
  getBedOccupancy: () => apiRequest<{ data: BedOccupancyReport }>("/reports/bed-occupancy").then(unwrap),
  getPharmacy: (range: DateRange) => apiRequest<{ data: PharmacyReport }>("/reports/pharmacy", { query: { ...range } }).then(unwrap),
  listPendingDues: (query: PendingDuesQuery) => apiRequest<PendingDuesPage>("/reports/pending-dues", { query: { ...query } }),

  exportUrl,
  // The browser downloads the workbook itself, so make sure the session is fresh first.
  async downloadExcel(report: ReportKey, query: ExportQuery = {}) {
    await ensureSession().catch(() => undefined);
    window.location.assign(exportUrl(report, query));
  },
};
