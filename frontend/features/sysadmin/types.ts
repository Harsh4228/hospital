// Response types for the sysadmin endpoints. Written to match backend/openapi.yaml.

export const SEVERITIES = ["INFO", "WARNING", "CRITICAL"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const ANNOUNCEMENT_KINDS = ["GENERAL", "MAINTENANCE"] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];
export type AnnouncementState = "SCHEDULED" | "ACTIVE" | "ENDED";
export const BACKUP_TYPES = ["FULL", "INCREMENTAL", "RESTORE_TEST"] as const;
export type BackupType = (typeof BACKUP_TYPES)[number];
export const BACKUP_STATUSES = ["SUCCESS", "FAILED"] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

export const SEVERITY_LABELS: Record<Severity, string> = { INFO: "Information", WARNING: "Warning", CRITICAL: "Critical" };
export const KIND_LABELS: Record<AnnouncementKind, string> = { GENERAL: "Announcement", MAINTENANCE: "Maintenance" };
export const STATE_LABELS: Record<AnnouncementState, string> = { SCHEDULED: "Scheduled", ACTIVE: "Live", ENDED: "Ended" };
export const BACKUP_TYPE_LABELS: Record<BackupType, string> = { FULL: "Full", INCREMENTAL: "Incremental", RESTORE_TEST: "Restore test" };
export const BACKUP_STATUS_LABELS: Record<BackupStatus, string> = { SUCCESS: "Succeeded", FAILED: "Failed" };

export interface BackupRun {
  id: string;
  ranAt: string;
  type: BackupType;
  status: BackupStatus;
  sizeMb: number | null;
  location: string | null;
  note: string | null;
  recordedBy: { id: string; name: string | null };
  createdAt: string;
}

export interface SystemStatus {
  app: { version: string; node: string; environment: "development" | "test" | "production"; uptimeSeconds: number };
  serverTime: string;
  timezone: string;
  database: { reachable: boolean; latencyMs: number | null };
  lastMigration: { name: string; appliedAt: string | null } | null;
  redis: { configured: boolean; reachable: boolean | null };
  switches: { key: string; enabled: boolean }[];
  backups: { lastSuccessful: BackupRun | null; lastRestoreTest: BackupRun | null; stale: boolean; staleAfterHours: number };
}

export interface Announcement {
  id: string;
  kind: AnnouncementKind;
  title: string;
  message: string;
  severity: Severity;
  startsAt: string;
  endsAt: string | null;
  audienceRoleKeys: string[];
  state: AnnouncementState;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ActiveAnnouncement {
  id: string;
  kind: AnnouncementKind;
  title: string;
  message: string;
  severity: Severity;
  startsAt: string;
  endsAt: string | null;
}

export interface AnnouncementsQuery {
  page: number;
  pageSize: number;
  search?: string;
  kind?: AnnouncementKind;
  state?: AnnouncementState;
  sort?: string;
}

export interface BackupsQuery {
  page: number;
  pageSize: number;
  search?: string;
  type?: BackupType;
  status?: BackupStatus;
  sort?: string;
}
