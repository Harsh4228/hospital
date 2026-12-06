// Fails `tsc` when these types drift from backend/openapi.yaml (see shared/api/contract.ts).
// Needs the System admin schemas from backend/wave7-snippets/sysadmin.md in openapi.yaml and
// `npm run gen:api`.
import type { ApiSchema, SameFields } from "@/shared/api/contract";
import type { ActiveAnnouncement, Announcement, BackupRun, SystemStatus } from "./types";

export const contract: [
  SameFields<SystemStatus, ApiSchema<"SystemStatus">>,
  SameFields<Announcement, ApiSchema<"Announcement">>,
  SameFields<ActiveAnnouncement, ApiSchema<"ActiveAnnouncement">>,
  SameFields<BackupRun, ApiSchema<"BackupRun">>,
] = [true, true, true, true];
