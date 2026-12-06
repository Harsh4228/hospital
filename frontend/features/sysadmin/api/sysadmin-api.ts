import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { ActiveAnnouncement, Announcement, AnnouncementKind, AnnouncementsQuery, BackupRun, BackupStatus, BackupsQuery, BackupType, Severity, SystemStatus } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export interface AnnouncementBody {
  kind: AnnouncementKind;
  title: string;
  message: string;
  severity: Severity;
  startsAt: string;
  endsAt: string | null;
  audienceRoleKeys: string[];
}

export interface BackupBody {
  ranAt: string;
  type: BackupType;
  status: BackupStatus;
  sizeMb: number | null;
  location: string | null;
  note: string | null;
}

export const sysadminApi = {
  status: () => apiRequest<{ data: SystemStatus }>("/sysadmin/status").then(unwrap),

  activeAnnouncements: () => apiRequest<{ data: ActiveAnnouncement[] }>("/sysadmin/announcements/active").then(unwrap),
  listAnnouncements: (query: AnnouncementsQuery) => apiRequest<Page<Announcement>>("/sysadmin/announcements", { query: { ...query } }),
  createAnnouncement: (body: AnnouncementBody, idempotencyKey?: string) =>
    apiRequest<{ data: Announcement }>("/sysadmin/announcements", { method: "POST", body, idempotencyKey }).then(unwrap),
  updateAnnouncement: (id: string, body: AnnouncementBody & { version: number }) =>
    apiRequest<{ data: Announcement }>(`/sysadmin/announcements/${id}`, { method: "PATCH", body }).then(unwrap),
  endAnnouncement: (id: string, version: number) =>
    apiRequest<{ data: Announcement }>(`/sysadmin/announcements/${id}/end`, { method: "POST", body: { version } }).then(unwrap),
  deleteAnnouncement: (id: string, version: number) => apiRequest<void>(`/sysadmin/announcements/${id}`, { method: "DELETE", query: { version } }),

  listBackups: (query: BackupsQuery) => apiRequest<Page<BackupRun>>("/sysadmin/backups", { query: { ...query } }),
  recordBackup: (body: BackupBody, idempotencyKey?: string) => apiRequest<{ data: BackupRun }>("/sysadmin/backups", { method: "POST", body, idempotencyKey }).then(unwrap),
};
