// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the EMR schemas from backend/wave2-snippets/emr.md in openapi.yaml and `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { EmrProblem, EmrSummary } from "./types";

export const contract: [SameFields<EmrProblem, ApiSchema<"EmrProblem">>, SameFields<EmrSummary, ApiSchema<"EmrSummary">>] = [true, true];
