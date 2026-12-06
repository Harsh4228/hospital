import type { Metadata } from "next";
import { SystemStatusPage } from "@/features/sysadmin";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "System status" };

export default function Page() {
  return (
    <RequirePermission permission="sysadmin.read">
      <SystemStatusPage />
    </RequirePermission>
  );
}
