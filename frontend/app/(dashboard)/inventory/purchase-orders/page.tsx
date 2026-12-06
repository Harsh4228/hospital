import type { Metadata } from "next";
import { PurchaseOrdersPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Purchase orders" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <PurchaseOrdersPage />
    </RequirePermission>
  );
}
