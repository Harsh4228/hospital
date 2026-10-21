"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { auditApi } from "../api/audit-api";
import type { AuditQuery } from "../types";

export function useAuditLogs(query: AuditQuery) {
  return useQuery({ queryKey: ["audit", "logs", query], queryFn: () => auditApi.list(query), placeholderData: keepPreviousData });
}
