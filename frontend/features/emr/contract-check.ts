// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { EmrProblem, EmrSummary } from "./types";

export const contract: [SameFields<EmrProblem, ApiSchema<"EmrProblem">>, SameFields<EmrSummary, ApiSchema<"EmrSummary">>] = [true, true];
