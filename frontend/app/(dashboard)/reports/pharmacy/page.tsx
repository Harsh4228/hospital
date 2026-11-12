import type { Metadata } from "next";
import { PharmacyReportPage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pharmacy sales and stock" };

export default function Page() {
  return (
    <RequirePermission permission="reports.revenue">
      <PharmacyReportPage />
    </RequirePermission>
  );
}
