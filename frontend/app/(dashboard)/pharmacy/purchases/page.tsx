import type { Metadata } from "next";
import { PurchasesPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pharmacy purchases" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <PurchasesPage />
    </RequirePermission>
  );
}
