import type { Metadata } from "next";
import { VendorReturnFormPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Return stock" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.returns.manage">
      <VendorReturnFormPage />
    </RequirePermission>
  );
}
