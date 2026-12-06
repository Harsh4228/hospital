// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { HousekeepingBoard, HousekeepingChecklist, HousekeepingRequest } from "./types";

export const contract: [
  SameFields<HousekeepingRequest, ApiSchema<"HousekeepingRequest">>,
  SameFields<HousekeepingBoard, ApiSchema<"HousekeepingBoard">>,
  SameFields<HousekeepingChecklist, ApiSchema<"HousekeepingChecklist">>,
] = [true, true, true];
