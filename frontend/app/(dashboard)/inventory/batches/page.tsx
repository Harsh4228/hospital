import type { Metadata } from "next";
import { BatchesPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Batches" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <BatchesPage />
    </RequirePermission>
  );
}
