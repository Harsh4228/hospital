import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { AuditLog, AuditQuery } from "../types";

export const auditApi = {
  list: (query: AuditQuery) => apiRequest<Page<AuditLog>>("/audit-logs", { query: { ...query } }),
};
