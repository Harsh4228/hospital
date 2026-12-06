// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { AmbulanceBoard, AmbulanceCrew, AmbulanceTrip, AmbulanceVehicle } from "./types";

export const contract: [
  SameFields<AmbulanceVehicle, ApiSchema<"AmbulanceVehicle">>,
  SameFields<AmbulanceCrew, ApiSchema<"AmbulanceCrew">>,
  SameFields<AmbulanceTrip, ApiSchema<"AmbulanceTrip">>,
  SameFields<AmbulanceBoard, ApiSchema<"AmbulanceBoard">>,
] = [true, true, true, true];
