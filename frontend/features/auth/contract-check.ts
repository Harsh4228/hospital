// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Me, Role, Session, User } from "./types";

export const contract: [
  SameFields<User, ApiSchema<"User">>,
  SameFields<Me, ApiSchema<"Me">>,
  SameFields<Role, ApiSchema<"Role">>,
  SameFields<Session, ApiSchema<"Session">>,
] = [true, true, true, true];
