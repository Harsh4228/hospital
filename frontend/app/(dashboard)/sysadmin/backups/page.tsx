import type { Metadata } from "next";
import { BackupsPage } from "@/features/sysadmin";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Backups" };

export default function Page() {
  return (
    <RequirePermission permission="sysadmin.read">
      <BackupsPage />
    </RequirePermission>
  );
}
