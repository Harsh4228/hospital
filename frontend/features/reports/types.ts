// Response types of the reports module, written to match backend/openapi.yaml
// (contract-check.ts fails tsc when they drift).

export interface CollectionMode {
  mode: string;
  receivedMinor: number;
  refundedMinor: number;
  netMinor: number;
  count: number;
}

export interface DailySummaryReport {
  date: string;
  opdVisits: number;
  opdCompleted: number;
  admissions: number;
  discharges: number;
  collections: { date: string; byMode: CollectionMode[]; receivedMinor: number; refundedMinor: number; netMinor: number };
}

export interface RevenueGroup {
  id: string | null;
  name: string;
  billCount: number;
  totalMinor: number;
}

export interface RevenueService {
  serviceId: string | null;
  code: string;
  name: string;
  category: string;
  quantity: number;
  totalMinor: number;
}

export interface RevenueReport {
  from: string;
  to: string;
  billCount: number;
  totalMinor: number;
  byDepartment: RevenueGroup[];
  byDoctor: RevenueGroup[];
  byService: RevenueService[];
}

export interface BedCounts {
  totalBeds: number;
  occupiedBeds: number;
  freeBeds: number;
  reservedBeds: number;
  cleaningBeds: number;
  occupancyPercent: number;
}

export interface WardOccupancy extends BedCounts {
  wardId: string;
  wardName: string;
}

export interface BedOccupancyReport extends BedCounts {
  at: string;
  byWard: WardOccupancy[];
}

export interface PharmacyMedicineSales {
  medicineId: string;
  code: string;
  name: string;
  quantity: number;
  totalMinor: number;
}

export interface PharmacyReport {
  from: string;
  to: string;
  saleCount: number;
  salesMinor: number;
  taxMinor: number;
  returnsMinor: number;
  netMinor: number;
  byMedicine: PharmacyMedicineSales[];
  stock: { batchCount: number; costValueMinor: number; mrpValueMinor: number; expiredCostValueMinor: number };
}

export interface PendingDue {
  billId: string;
  billNumber: string;
  patient: { id: string; mrn: string; fullName: string };
  finalisedAt: string;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  daysOutstanding: number;
}

export interface PendingDuesSummary {
  billCount: number;
  dueMinor: number;
}

export interface PendingDuesPage {
  data: PendingDue[];
  meta: { page: number; pageSize: number; total: number };
  summary: PendingDuesSummary;
}

export interface DateRange {
  from: string;
  to: string;
}

export interface PendingDuesQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
  from?: string;
  to?: string;
}

// The reports, their pages and the permission each needs (the API checks it too).
export const REPORTS = {
  "daily-summary": { title: "Daily summary", description: "OPD visits, admissions, discharges and money collected on one day", permission: "reports.read" },
  revenue: { title: "Revenue", description: "Final bills by department, doctor and service", permission: "reports.revenue" },
  "bed-occupancy": { title: "Bed occupancy", description: "Beds in use now, by ward", permission: "reports.read" },
  pharmacy: { title: "Pharmacy sales and stock", description: "Sales, returns, and the value of stock now", permission: "reports.revenue" },
  "pending-dues": { title: "Pending dues", description: "Final bills with money still to collect, by patient", permission: "reports.dues" },
} as const;

export type ReportKey = keyof typeof REPORTS;
export const REPORT_KEYS = Object.keys(REPORTS) as ReportKey[];
export const isReportKey = (value: string): value is ReportKey => Object.hasOwn(REPORTS, value);

// Words for the codes the reports carry; an unknown code is shown as it is.
export const PAYMENT_MODE_LABELS: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  ADVANCE: "From deposit",
};

export const SERVICE_CATEGORY_LABELS: Record<string, string> = {
  CONSULTATION: "Consultation",
  PROCEDURE: "Procedure",
  ROOM: "Room",
  LAB_TEST: "Lab test",
  IMAGING: "Imaging",
  NURSING: "Nursing",
  OTHER: "Other",
  PHARMACY: "Pharmacy",
};
