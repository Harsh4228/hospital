// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { RadiologyOrder, RadiologyOrderSummary } from "./types";

export const contract: [
  SameFields<RadiologyOrderSummary, ApiSchema<"RadiologyOrderSummary">>,
  SameFields<RadiologyOrder, ApiSchema<"RadiologyOrder">>,
] = [true, true];
