// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { BillDetail, BillItem, BillSummary, Collections, PatientAccount, PatientRef, Payment, ServiceUsed } from "./types";

export const contract: [
  SameFields<PatientRef, ApiSchema<"PatientRef">>,
  SameFields<BillItem, ApiSchema<"BillItem">>,
  SameFields<BillSummary, ApiSchema<"BillSummary">>,
  SameFields<BillDetail, ApiSchema<"BillDetail">>,
  SameFields<Payment, ApiSchema<"Payment">>,
  SameFields<PatientAccount, ApiSchema<"PatientAccount">>,
  SameFields<ServiceUsed, ApiSchema<"ServiceUsed">>,
  SameFields<Collections, ApiSchema<"Collections">>,
] = [true, true, true, true, true, true, true, true];
