// Test data for the assets feature's tests, shaped like the API's responses.
import type { Asset, Breakdown, PmSchedule } from "./types";

export function asset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: "asset-1",
    assetTag: "AST-000001",
    name: "Ventilator",
    category: "MEDICAL_EQUIPMENT",
    make: "Drager",
    model: "V500",
    serialNumber: "SN-1",
    department: { id: "dept-1", name: "ICU" },
    location: null,
    supplier: null,
    purchaseDate: "2024-12-06",
    costPaise: 100_000_000,
    salvagePaise: 10_000_000,
    usefulLifeYears: 10,
    warrantyEndsOn: null,
    amcEndsOn: null,
    underWarranty: false,
    underAmc: false,
    status: "IN_USE",
    condemnedAt: null,
    condemnReason: null,
    depreciation: { annualPaise: 9_000_000, accumulatedPaise: 18_000_000, bookValuePaise: 82_000_000, lifeUsed: 0.2, fullyDepreciatedOn: "2034-12-04" },
    createdAt: "2026-12-01T04:30:00Z",
    version: 1,
    ...overrides,
  };
}

const ref = { id: "asset-1", assetTag: "AST-000001", name: "Ventilator", status: "IN_USE" as const };

export function schedule(overrides: Partial<PmSchedule> = {}): PmSchedule {
  return { id: "pm-1", asset: ref, title: "Quarterly PM", frequencyDays: 90, nextDueOn: "2026-12-01", lastDoneOn: null, checklist: ["Filters", "Alarms"], isActive: true, overdue: true, daysUntilDue: -5, version: 3, ...overrides };
}

export function breakdown(overrides: Partial<Breakdown> = {}): Breakdown {
  return {
    id: "bd-1",
    asset: { ...ref, status: "OUT_OF_ORDER" },
    description: "Alarm fails",
    status: "ASSIGNED",
    reportedAt: "2026-12-06T04:30:00Z",
    reportedBy: { id: "u1", name: "Nurse Asha" },
    assignedTo: "MedServe",
    assignedAt: "2026-12-06T05:00:00Z",
    resolvedAt: null,
    resolvedBy: null,
    resolution: null,
    vendor: null,
    costPaise: 0,
    downtimeMinutes: null,
    version: 2,
    ...overrides,
  };
}
