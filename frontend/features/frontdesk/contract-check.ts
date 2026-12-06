// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { BedAvailability, PatientLocation, VisitorPass } from "./types";

export const contract: [
  SameFields<BedAvailability, ApiSchema<"BedAvailability">>,
  SameFields<PatientLocation, ApiSchema<"PatientLocation">>,
  SameFields<VisitorPass, ApiSchema<"VisitorPass">>,
] = [true, true, true];
