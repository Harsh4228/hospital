// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { AuditLog } from "./types";

export const contract: [SameFields<AuditLog, ApiSchema<"AuditLog">>] = [true];
