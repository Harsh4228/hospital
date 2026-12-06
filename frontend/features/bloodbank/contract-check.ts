// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { BloodDonation, BloodDonor, BloodRequest, BloodStock, BloodUnit } from "./types";

export const contract: [
  SameFields<BloodDonor, ApiSchema<"BloodDonor">>,
  SameFields<BloodUnit, ApiSchema<"BloodUnit">>,
  SameFields<BloodDonation, ApiSchema<"BloodDonation">>,
  SameFields<BloodStock, ApiSchema<"BloodStock">>,
  SameFields<BloodRequest, ApiSchema<"BloodRequest">>,
] = [true, true, true, true, true];
