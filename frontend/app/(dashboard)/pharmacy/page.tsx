import type { Metadata } from "next";
import { PharmacyOverviewPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pharmacy" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <PharmacyOverviewPage />
    </RequirePermission>
  );
}
