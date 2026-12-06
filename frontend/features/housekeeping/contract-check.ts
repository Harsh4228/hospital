// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the Housekeeping schemas from backend/wave6-snippets/housekeeping.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { HousekeepingBoard, HousekeepingChecklist, HousekeepingRequest } from "./types";

export const contract: [
  SameFields<HousekeepingRequest, ApiSchema<"HousekeepingRequest">>,
  SameFields<HousekeepingBoard, ApiSchema<"HousekeepingBoard">>,
  SameFields<HousekeepingChecklist, ApiSchema<"HousekeepingChecklist">>,
] = [true, true, true];
