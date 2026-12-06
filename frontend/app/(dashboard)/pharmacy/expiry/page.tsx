import type { Metadata } from "next";
import { ExpiryReportPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Expiry report" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <ExpiryReportPage />
    </RequirePermission>
  );
}
