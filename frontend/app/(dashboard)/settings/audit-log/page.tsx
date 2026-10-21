import type { Metadata } from "next";
import { AuditLogPage } from "@/features/audit";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Audit log" };

export default function Page() {
  return (
    <RequirePermission permission="audit.read">
      <AuditLogPage />
    </RequirePermission>
  );
}
