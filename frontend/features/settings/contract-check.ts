// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Department, Hospital, IdFormat, PublicHospital, Service, Tax } from "./types";

export const contract: [
  SameFields<Hospital, ApiSchema<"Hospital">>,
  SameFields<Department, ApiSchema<"Department">>,
  SameFields<Tax, ApiSchema<"Tax">>,
  SameFields<Service, ApiSchema<"Service">>,
  SameFields<IdFormat, ApiSchema<"IdFormat">>,
  SameFields<PublicHospital, ApiSchema<"PublicHospital">>,
] = [true, true, true, true, true, true];
