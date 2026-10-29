import type { Metadata } from "next";
import { ReceiptsPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Receipts" };

export default function Page() {
  return (
    <RequirePermission permission="billing.read">
      <ReceiptsPage />
    </RequirePermission>
  );
}
