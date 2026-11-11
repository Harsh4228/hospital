"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationsApi } from "../api/notifications-api";
import type { NotificationsQuery } from "../types";

// Polled, not pushed (no websockets in v1).
export const NOTIFICATIONS_POLL_MS = 30_000;

export const notificationsKeys = {
  all: ["notifications"] as const,
  counts: ["notifications", "counts"] as const,
  list: (query: NotificationsQuery) => ["notifications", "list", query] as const,
};

export function useNotificationCounts() {
  return useQuery({
    queryKey: notificationsKeys.counts,
    queryFn: notificationsApi.counts,
    refetchInterval: NOTIFICATIONS_POLL_MS,
  });
}

export function useNotifications(query: NotificationsQuery, { enabled = true } = {}) {
  return useQuery({
    queryKey: notificationsKeys.list(query),
    queryFn: () => notificationsApi.list(query),
    refetchInterval: NOTIFICATIONS_POLL_MS,
    enabled,
  });
}

function useNotificationMutation<A>(fn: (arg: A) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKeys.all }),
  });
}

export const useMarkNotificationRead = () => useNotificationMutation((id: string) => notificationsApi.markRead(id));
export const useMarkAllNotificationsRead = () => useNotificationMutation(() => notificationsApi.markAllRead());
export const useAcknowledgeNotification = () => useNotificationMutation((id: string) => notificationsApi.acknowledge(id));
