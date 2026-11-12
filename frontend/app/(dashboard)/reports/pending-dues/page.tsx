import type { Metadata } from "next";
import { PendingDuesPage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pending dues" };

export default function Page() {
  return (
    <RequirePermission permission="reports.dues">
      <PendingDuesPage />
    </RequirePermission>
  );
}
