// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { OtChecklistPhase, OtSchedule, OtSurgery, OtTheatre } from "./types";

export const contract: [
  SameFields<OtTheatre, ApiSchema<"OtTheatre">>,
  SameFields<OtSurgery, ApiSchema<"OtSurgery">>,
  SameFields<OtSchedule, ApiSchema<"OtSchedule">>,
  SameFields<OtChecklistPhase, ApiSchema<"OtChecklistPhase">>,
] = [true, true, true, true];
