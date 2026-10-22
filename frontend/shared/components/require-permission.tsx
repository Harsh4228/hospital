"use client";

import type { ReactNode } from "react";
import { usePermission } from "@/shared/hooks/use-permission";
import { Alert } from "./alert";

interface RequirePermissionProps {
  permission: string;
  children: ReactNode;
  // What to show without the permission. Default: an explanation, for whole pages.
  // Pass null to hide a section of a page silently.
  fallback?: ReactNode;
}

// Shows a plain explanation instead of a screen of failed requests.
export function RequirePermission({ permission, children, fallback }: RequirePermissionProps) {
  const allowed = usePermission(permission);
  if (allowed) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;
  return (
    <Alert tone="info" title="You don't have access to this page">
      Ask an admin to give your role the &ldquo;{permission}&rdquo; permission if you need it.
    </Alert>
  );
}
