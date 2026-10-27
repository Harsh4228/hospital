// Written to match backend/openapi.yaml.

export const AUDIT_ACTIONS = [
  "read",
  "create",
  "update",
  "delete",
  "deactivate",
  "reactivate",
  "login",
  "login_failed",
  "logout",
  "password_change",
  "password_reset",
  "permissions_change",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLog {
  id: string;
  occurredAt: string;
  userId: string | null;
  userName: string | null;
  action: AuditAction;
  entity: string;
  entityId: string | null;
  patientId: string | null;
  summary: string | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export interface AuditQuery {
  // API sort: "occurredAt" (oldest first) or "-occurredAt" (newest first, the default).
  sort?: string;
  page: number;
  pageSize: number;
  search?: string;
  action?: AuditAction;
  userId?: string;
  from?: string;
  to?: string;
}
