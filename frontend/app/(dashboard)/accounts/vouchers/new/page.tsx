import type { Metadata } from "next";
import { NewVoucherPage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Post voucher" };

export default function Page() {
  return (
    <RequirePermission permission="accounts.vouchers.manage">
      <NewVoucherPage />
    </RequirePermission>
  );
}
