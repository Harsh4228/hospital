// Written to match backend/openapi.yaml (Notification, NotificationCounts); contract-check.ts guards it.

export type NotificationKind = "LAB_RESULT" | "LAB_CRITICAL" | "PHARMACY_STOCK_LOW" | "INVENTORY_STOCK_LOW" | "IPD_ADMISSION" | "CSSD_RECALL";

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

// Messages to patients (GET /notifications/outbound).
export type OutboundStatus = "QUEUED" | "SENT" | "FAILED" | "NOT_SENT_DISABLED";

export interface OutboundMessage {
  id: string;
  channel: "SMS" | "WHATSAPP" | "EMAIL";
  // Masked by the API, e.g. 98•••••210.
  recipient: string;
  template: string;
  body: string;
  status: OutboundStatus;
  error: string | null;
  patientId: string | null;
  entityType: string | null;
  entityId: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface OutboundQuery {
  page: number;
  pageSize: number;
  status?: OutboundStatus;
  patientId?: string;
}
