// Written to match backend/openapi.yaml (Notification, NotificationCounts); contract-check.ts guards it.

export type NotificationKind = "LAB_RESULT" | "LAB_CRITICAL" | "PHARMACY_STOCK_LOW" | "INVENTORY_STOCK_LOW" | "IPD_ADMISSION";

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  // An app path such as /lab/orders/<id>.
  link: string | null;
  patientId: string | null;
  readAt: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface NotificationCounts {
  unread: number;
  // Critical alerts not yet acknowledged.
  critical: number;
}

export interface NotificationsQuery {
  page?: number;
  pageSize?: number;
  unread?: boolean;
  critical?: boolean;
}
