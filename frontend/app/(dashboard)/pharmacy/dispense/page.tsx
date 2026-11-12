import type { Metadata } from "next";
import { DispenseWorklistPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Dispense prescriptions" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.dispense">
      <DispenseWorklistPage />
    </RequirePermission>
  );
}
