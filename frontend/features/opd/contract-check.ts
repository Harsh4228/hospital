// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { OpdVisit, OpdVisitSummary } from "./types";

export const contract: [
  SameFields<OpdVisitSummary, ApiSchema<"OpdVisitSummary">>,
  SameFields<OpdVisit, ApiSchema<"OpdVisit">>,
] = [true, true];

