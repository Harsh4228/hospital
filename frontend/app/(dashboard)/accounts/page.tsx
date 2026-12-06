import type { Metadata } from "next";
import { ChartOfAccountsPage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Chart of accounts" };

export default function Page() {
  return (
    <RequirePermission permission="accounts.read">
      <ChartOfAccountsPage />
    </RequirePermission>
  );
}
