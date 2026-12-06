// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { Notification, NotificationCounts, OutboundMessage } from "./types";

export const contract: [
  SameFields<Notification, ApiSchema<"Notification">>,
  SameFields<NotificationCounts, ApiSchema<"NotificationCounts">>,
  SameFields<OutboundMessage, ApiSchema<"OutboundMessage">>,
] = [true, true, true];
