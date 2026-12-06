import type { Metadata } from "next";
import { NewSupplierReturnPage } from "@/features/pharmacy";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Return stock to supplier" };

export default function Page() {
  return (
    <RequirePermission permission="pharmacy.supplier_returns.manage">
      <NewSupplierReturnPage />
    </RequirePermission>
  );
}
