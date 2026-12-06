// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Run `npm run gen:api` after the nursing paths from backend/wave2-snippets/nursing.md are in openapi.yaml.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { IoChart, IoEntry, NursingHandover, WardHandoverList } from "./types";

export const contract: [
  SameFields<NursingHandover, ApiSchema<"NursingHandover">>,
  SameFields<WardHandoverList, ApiSchema<"WardHandoverList">>,
  SameFields<IoEntry, ApiSchema<"IoEntry">>,
  SameFields<IoChart, ApiSchema<"IoChart">>,
] = [true, true, true, true];
