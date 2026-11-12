// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type {
  BedCounts,
  BedOccupancyReport,
  DailySummaryReport,
  PendingDue,
  PendingDuesSummary,
  PharmacyMedicineSales,
  PharmacyReport,
  RevenueGroup,
  RevenueReport,
  RevenueService,
  WardOccupancy,
} from "./types";

export const contract: [
  SameFields<DailySummaryReport, ApiSchema<"DailySummaryReport">>,
  SameFields<RevenueGroup, ApiSchema<"RevenueGroup">>,
  SameFields<RevenueService, ApiSchema<"RevenueService">>,
  SameFields<RevenueReport, ApiSchema<"RevenueReport">>,
  SameFields<BedCounts, ApiSchema<"BedCounts">>,
  SameFields<WardOccupancy, ApiSchema<"WardOccupancy">>,
  SameFields<BedOccupancyReport, ApiSchema<"BedOccupancyReport">>,
  SameFields<PharmacyMedicineSales, ApiSchema<"PharmacyMedicineSales">>,
  SameFields<PharmacyReport, ApiSchema<"PharmacyReport">>,
  SameFields<PharmacyReport["stock"], ApiSchema<"PharmacyReport">["stock"]>,
  SameFields<PendingDue, ApiSchema<"PendingDue">>,
  SameFields<PendingDuesSummary, ApiSchema<"PendingDuesSummary">>,
] = [true, true, true, true, true, true, true, true, true, true, true, true];
