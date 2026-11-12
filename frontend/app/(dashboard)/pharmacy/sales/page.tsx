import type { Metadata } from "next";
import { SalesPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pharmacy sales" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <SalesPage />
    </RequirePermission>
  );
}
