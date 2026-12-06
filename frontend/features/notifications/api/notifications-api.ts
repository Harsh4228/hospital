import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { Notification, NotificationCounts, NotificationsQuery, OutboundMessage, OutboundQuery } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const notificationsApi = {
  list: (query: NotificationsQuery) =>
    apiRequest<Page<Notification>>("/notifications", {
      query: {
        page: query.page,
        pageSize: query.pageSize,
        unread: query.unread ? "true" : undefined,
        critical: query.critical ? "true" : undefined,
      },
    }),

  counts: () => apiRequest<{ data: NotificationCounts }>("/notifications/unread-count").then(unwrap),

  markRead: (id: string) => apiRequest<{ data: Notification }>(`/notifications/${id}/read`, { method: "POST" }).then(unwrap),

  markAllRead: () => apiRequest<{ data: { updated: number } }>("/notifications/read-all", { method: "POST" }).then(unwrap),

  acknowledge: (id: string) =>
    apiRequest<{ data: Notification }>(`/notifications/${id}/acknowledge`, { method: "POST" }).then(unwrap),

  listOutbound: (query: OutboundQuery) =>
    apiRequest<Page<OutboundMessage> & { messagingEnabled: boolean }>("/notifications/outbound", { query: { ...query } }),

  resendOutbound: (id: string) =>
    apiRequest<{ data: OutboundMessage }>(`/notifications/outbound/${id}/resend`, { method: "POST" }).then(unwrap),
};
