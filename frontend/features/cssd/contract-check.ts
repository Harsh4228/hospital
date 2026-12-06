// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { CssdCycle, CssdCycleSet, CssdIssue, CssdSet, CssdSetDetail } from "./types";

export const contract: [
  SameFields<CssdSet, ApiSchema<"CssdSet">>,
  SameFields<CssdSetDetail, ApiSchema<"CssdSetDetail">>,
  SameFields<CssdIssue, ApiSchema<"CssdIssue">>,
  SameFields<CssdCycle, ApiSchema<"CssdCycle">>,
  SameFields<CssdCycleSet, ApiSchema<"CssdCycleSet">>,
] = [true, true, true, true, true];
