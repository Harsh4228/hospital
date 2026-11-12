import type { Metadata } from "next";
import { DailySummaryPage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Daily summary" };

export default function Page() {
  return (
    <RequirePermission permission="reports.read">
      <DailySummaryPage />
    </RequirePermission>
  );
}
