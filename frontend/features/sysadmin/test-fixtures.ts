// Test data for the sysadmin feature's tests, shaped like the API's responses.
import type { Announcement, BackupRun, SystemStatus } from "./types";

export function announcement(overrides: Partial<Announcement> = {}): Announcement {
  return {
    id: "ann-1",
    kind: "GENERAL",
    title: "Lab system slow",
    message: "Results may take longer this morning.",
    severity: "WARNING",
    startsAt: "2026-12-06T03:00:00Z",
    endsAt: null,
    audienceRoleKeys: [],
    state: "ACTIVE",
    createdByName: "Asha Rao",
    createdAt: "2026-12-06T03:00:00Z",
    updatedAt: "2026-12-06T03:00:00Z",
    version: 2,
    ...overrides,
  };
}

export function backupRun(overrides: Partial<BackupRun> = {}): BackupRun {
  return {
    id: "bk-1",
    ranAt: "2026-12-06T00:30:00Z",
    type: "FULL",
    status: "SUCCESS",
    sizeMb: 2048,
    location: "s3://backups/nightly",
    note: null,
    recordedBy: { id: "u1", name: "Asha Rao" },
    createdAt: "2026-12-06T00:40:00Z",
    ...overrides,
  };
}

export function systemStatus(overrides: Partial<SystemStatus> = {}): SystemStatus {
  return {
    app: { version: "1.0.0", node: "v24.11.0", environment: "production", uptimeSeconds: 93_784 },
    serverTime: "2026-12-06T06:00:00Z",
    timezone: "Asia/Kolkata",
    database: { reachable: true, latencyMs: 3 },
    lastMigration: { name: "20261206580000_sysadmin", appliedAt: "2026-12-06T00:00:00Z" },
    redis: { configured: false, reachable: null },
    switches: [
      { key: "ABDM_ENABLED", enabled: false },
      { key: "AI_FEATURES_ENABLED", enabled: true },
    ],
    backups: { lastSuccessful: backupRun(), lastRestoreTest: null, stale: false, staleAfterHours: 24 },
    ...overrides,
  };
}
