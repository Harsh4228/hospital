import type { Metadata } from "next";
import { SupplierReturnsPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Returns to suppliers" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.read">
      <SupplierReturnsPage />
    </RequirePermission>
  );
}
