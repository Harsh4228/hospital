import type { Metadata } from "next";
import { TrialBalancePage } from "@/features/accounts";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Trial balance" };

export default function Page() {
  return (
    <RequirePermission permission="accounts.read">
      <TrialBalancePage />
    </RequirePermission>
  );
}
