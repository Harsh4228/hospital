import type { Metadata } from "next";
import { ReceiveGoodsPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Receive goods" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.purchases.create">
      <ReceiveGoodsPage />
    </RequirePermission>
  );
}
