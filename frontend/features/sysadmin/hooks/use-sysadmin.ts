"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIdempotencyKey } from "@/shared/hooks/use-idempotency-key";
import { CACHE, POLL } from "@/shared/lib/query-policy";
import { sysadminApi, type AnnouncementBody, type BackupBody } from "../api/sysadmin-api";
import type { AnnouncementsQuery, BackupsQuery } from "../types";

export const sysadminKeys = {
  all: ["sysadmin"] as const,
  status: ["sysadmin", "status"] as const,
  active: ["sysadmin", "announcements", "active"] as const,
  announcements: ["sysadmin", "announcements"] as const,
  announcementList: (query: AnnouncementsQuery) => ["sysadmin", "announcements", "list", query] as const,
  backups: ["sysadmin", "backups"] as const,
  backupList: (query: BackupsQuery) => ["sysadmin", "backups", "list", query] as const,
};

export function useSystemStatus() {
  return useQuery({ queryKey: sysadminKeys.status, queryFn: sysadminApi.status, ...CACHE.live(POLL.desk) });
}

export function useActiveAnnouncements() {
  return useQuery({ queryKey: sysadminKeys.active, queryFn: sysadminApi.activeAnnouncements, ...CACHE.live(POLL.desk) });
}

export function useAnnouncements(query: AnnouncementsQuery) {
  return useQuery({ queryKey: sysadminKeys.announcementList(query), queryFn: () => sysadminApi.listAnnouncements(query), placeholderData: keepPreviousData });
}

export function useBackups(query: BackupsQuery) {
  return useQuery({ queryKey: sysadminKeys.backupList(query), queryFn: () => sysadminApi.listBackups(query), placeholderData: keepPreviousData });
}

function useRefreshAnnouncements() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: sysadminKeys.announcements });
}

export function useCreateAnnouncement() {
  const idem = useIdempotencyKey();
  const refresh = useRefreshAnnouncements();
  return useMutation({
    mutationFn: (body: AnnouncementBody) => sysadminApi.createAnnouncement(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      refresh();
    },
  });
}

export function useUpdateAnnouncement() {
  const refresh = useRefreshAnnouncements();
  return useMutation({
    mutationFn: ({ id, ...body }: AnnouncementBody & { id: string; version: number }) => sysadminApi.updateAnnouncement(id, body),
    onSuccess: refresh,
    meta: { invalidates: [sysadminKeys.announcements] },
  });
}

export function useEndAnnouncement() {
  const refresh = useRefreshAnnouncements();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => sysadminApi.endAnnouncement(id, version),
    onSuccess: refresh,
    meta: { invalidates: [sysadminKeys.announcements] },
  });
}

export function useDeleteAnnouncement() {
  const refresh = useRefreshAnnouncements();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => sysadminApi.deleteAnnouncement(id, version),
    onSuccess: refresh,
    meta: { invalidates: [sysadminKeys.announcements] },
  });
}

export function useRecordBackup() {
  const idem = useIdempotencyKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BackupBody) => sysadminApi.recordBackup(body, idem.keyFor(body)),
    onSuccess: () => {
      idem.reset();
      queryClient.invalidateQueries({ queryKey: sysadminKeys.backups });
      queryClient.invalidateQueries({ queryKey: sysadminKeys.status });
    },
  });
}
