// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Quality schemas from backend/wave7-snippets/quality.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Incident, IncidentCapa, IncidentReceipt, QualityAudit, QualityChecklist, QualityDashboard, QualityIndicator, QualityIndicatorTrend, QualityIndicatorValue } from "./types";

export const contract: [
  SameFields<Incident, ApiSchema<"Incident">>,
  SameFields<IncidentCapa, ApiSchema<"IncidentCapa">>,
  SameFields<IncidentReceipt, ApiSchema<"IncidentReceipt">>,
  SameFields<QualityIndicator, ApiSchema<"QualityIndicator">>,
  SameFields<QualityIndicatorValue, ApiSchema<"QualityIndicatorValue">>,
  SameFields<QualityIndicatorTrend, ApiSchema<"QualityIndicatorTrend">>,
  SameFields<QualityChecklist, ApiSchema<"QualityChecklist">>,
  SameFields<QualityAudit, ApiSchema<"QualityAudit">>,
  SameFields<QualityDashboard, ApiSchema<"QualityDashboard">>,
] = [true, true, true, true, true, true, true, true, true];
