import type { Metadata } from "next";
import { BillsPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Bills" };

export default function Page() {
  return (
    <RequirePermission permission="billing.read">
      <BillsPage />
    </RequirePermission>
  );
}
