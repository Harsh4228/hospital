// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Run `npm run gen:api` after the ICU paths were added to openapi.yaml.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { IcuEntry, IcuFlowsheet, IcuPatient } from "./types";

export const contract: [
  SameFields<IcuEntry, ApiSchema<"IcuEntry">>,
  SameFields<IcuPatient, ApiSchema<"IcuPatient">>,
  SameFields<IcuFlowsheet, ApiSchema<"IcuFlowsheet">>,
] = [true, true, true];
