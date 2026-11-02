// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { PortalLink, PortalView } from "./types";

export const contract: [SameFields<PortalLink, ApiSchema<"PortalLink">>, SameFields<PortalView, ApiSchema<"PortalView">>] = [true, true];
