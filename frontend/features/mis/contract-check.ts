// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { MisCount, MisDashboard, MisDiseaseRow, MisDiseaseStats, MisDoctorPerformance, MisDoctorRow, MisMetric, MisRevenueGroup, MisServiceTypeRevenue, MisTrendDay } from "./types";

export const contract: [
  SameFields<MisMetric, ApiSchema<"MisMetric">>,
  SameFields<MisRevenueGroup, ApiSchema<"RevenueGroup">>,
  SameFields<MisServiceTypeRevenue, ApiSchema<"MisServiceTypeRevenue">>,
  SameFields<MisCount, ApiSchema<"MisCount">>,
  SameFields<MisTrendDay, ApiSchema<"MisTrendDay">>,
  SameFields<MisDashboard, ApiSchema<"MisDashboard">>,
  SameFields<MisDashboard["metrics"], ApiSchema<"MisDashboard">["metrics"]>,
  SameFields<MisDashboard["bedOccupancy"], ApiSchema<"MisDashboard">["bedOccupancy"]>,
  SameFields<MisDoctorRow, ApiSchema<"MisDoctorRow">>,
  SameFields<MisDoctorPerformance, ApiSchema<"MisDoctorPerformance">>,
  SameFields<MisDiseaseRow, ApiSchema<"MisDiseaseRow">>,
  SameFields<MisDiseaseStats, ApiSchema<"MisDiseaseStats">>,
] = [true, true, true, true, true, true, true, true, true, true, true, true];
