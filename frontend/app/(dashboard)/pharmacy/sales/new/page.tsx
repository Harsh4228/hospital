import type { Metadata } from "next";
import { NewSalePage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "New counter sale" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.dispense">
      <NewSalePage />
    </RequirePermission>
  );
}
