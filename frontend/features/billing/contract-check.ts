// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { BillDetail, BillItem, BillSummary, Collections, Corporate, CreditNote, PatientAccount, PatientRef, Payment, ServiceUsed, Tariff } from "./types";

export const contract: [
  SameFields<PatientRef, ApiSchema<"PatientRef">>,
  SameFields<BillItem, ApiSchema<"BillItem">>,
  SameFields<BillSummary, ApiSchema<"BillSummary">>,
  SameFields<BillDetail, ApiSchema<"BillDetail">>,
  SameFields<Payment, ApiSchema<"Payment">>,
  SameFields<PatientAccount, ApiSchema<"PatientAccount">>,
  SameFields<ServiceUsed, ApiSchema<"ServiceUsed">>,
  SameFields<Collections, ApiSchema<"Collections">>,
  SameFields<Tariff, ApiSchema<"Tariff">>,
  SameFields<Corporate, ApiSchema<"Corporate">>,
  SameFields<CreditNote, ApiSchema<"CreditNote">>,
] = [true, true, true, true, true, true, true, true, true, true, true];
