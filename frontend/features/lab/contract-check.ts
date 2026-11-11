// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type {
  LabOrderDetail,
  LabOrderSummary,
  LabTestDetail,
  LabTestSummary,
} from "./types";

export const contract: [
  SameFields<LabTestSummary, ApiSchema<"LabTestSummary">>,
  SameFields<LabTestDetail, ApiSchema<"LabTestDetail">>,
  SameFields<LabOrderSummary, ApiSchema<"LabOrderSummary">>,
  SameFields<LabOrderDetail, ApiSchema<"LabOrderDetail">>,
] = [true, true, true, true];

