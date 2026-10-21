"use client";

import { useSessionInfo } from "@/shared/lib/session-context";

// Hides UI the user cannot use. The API enforces the same permission; this only avoids
// showing buttons that would fail.
export function usePermission(permission: string): boolean {
  return useSessionInfo().permissions.has(permission);
}
