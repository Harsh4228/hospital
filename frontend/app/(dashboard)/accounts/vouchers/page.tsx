import type { Metadata } from "next";
import { VouchersPage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Vouchers" };

export default function Page() {
  return (
    <RequirePermission permission="accounts.read">
      <VouchersPage />
    </RequirePermission>
  );
}
