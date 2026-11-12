import type { Metadata } from "next";
import { ReportsIndexPage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return (
    <RequirePermission permission="reports.read">
      <ReportsIndexPage />
    </RequirePermission>
  );
}
