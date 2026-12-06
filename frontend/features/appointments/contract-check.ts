// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Appointment, DoctorDay, DoctorSlots, QueueBoard } from "./types";

export const contract: [
  SameFields<DoctorDay, ApiSchema<"DoctorDay">>,
  SameFields<DoctorSlots, ApiSchema<"DoctorSlots">>,
  SameFields<Appointment, ApiSchema<"Appointment">>,
  SameFields<QueueBoard, ApiSchema<"QueueBoard">>,
] = [true, true, true, true];
