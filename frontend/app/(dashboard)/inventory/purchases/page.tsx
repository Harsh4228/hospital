import type { Metadata } from "next";
import { PurchasesPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Goods received" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <PurchasesPage />
    </RequirePermission>
  );
}
