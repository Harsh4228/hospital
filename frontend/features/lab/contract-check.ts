// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type {
  LabOrderDetail,
  LabOrderItemDetail,
  LabOrderSummary,
  LabOutsourceDetail,
  LabPackage,
  LabTestDetail,
  LabTestSummary,
} from "./types";

export const contract: [
  SameFields<LabTestSummary, ApiSchema<"LabTestSummary">>,
  SameFields<LabTestDetail, ApiSchema<"LabTestDetail">>,
  SameFields<LabOrderSummary, ApiSchema<"LabOrderSummary">>,
  SameFields<LabOrderDetail, ApiSchema<"LabOrderDetail">>,
  SameFields<LabOrderItemDetail, ApiSchema<"LabOrderItemDetail">>,
  SameFields<LabOutsourceDetail, ApiSchema<"LabOutsourceDetail">>,
  SameFields<LabPackage, ApiSchema<"LabPackage">>,
] = [true, true, true, true, true, true, true];
