import type { Metadata } from "next";
import { StockPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Items" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <StockPage />
    </RequirePermission>
  );
}
