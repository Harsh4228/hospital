"use client";

import type { ReactNode } from "react";
import { usePermission } from "@/shared/hooks/use-permission";
import { Alert } from "./alert";

// Page-level gate: shows a plain explanation instead of a screen of failed requests.
export function RequirePermission({ permission, children }: { permission: string; children: ReactNode }) {
  const allowed = usePermission(permission);
  if (allowed) return <>{children}</>;
  return (
    <Alert tone="info" title="You don't have access to this page">
      Ask an admin to give your role the &ldquo;{permission}&rdquo; permission if you need it.
    </Alert>
  );
}
