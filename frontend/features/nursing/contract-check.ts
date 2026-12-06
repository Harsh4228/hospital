// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { IoChart, IoEntry, NursingHandover, WardHandoverList } from "./types";

export const contract: [
  SameFields<NursingHandover, ApiSchema<"NursingHandover">>,
  SameFields<WardHandoverList, ApiSchema<"WardHandoverList">>,
  SameFields<IoEntry, ApiSchema<"IoEntry">>,
  SameFields<IoChart, ApiSchema<"IoChart">>,
] = [true, true, true, true];
