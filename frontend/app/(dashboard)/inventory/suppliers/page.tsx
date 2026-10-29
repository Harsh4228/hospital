import type { Metadata } from "next";
import { SuppliersPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Suppliers" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <SuppliersPage />
    </RequirePermission>
  );
}
