// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { AncVisit, DialysisSession, PhysioPlan, PhysioSession, Pregnancy } from "./types";

export const contract: [
  SameFields<Pregnancy, ApiSchema<"Pregnancy">>,
  SameFields<AncVisit, ApiSchema<"AncVisit">>,
  SameFields<DialysisSession, ApiSchema<"DialysisSession">>,
  SameFields<PhysioPlan, ApiSchema<"PhysioPlan">>,
  SameFields<PhysioSession, ApiSchema<"PhysioSession">>,
] = [true, true, true, true, true];
