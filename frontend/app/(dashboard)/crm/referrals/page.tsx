import type { Metadata } from "next";
import { ReferralSourcesPage } from "@/features/crm";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Referral sources" };

export default function Page() {
  return (
    <RequirePermission permission="crm.read">
      <ReferralSourcesPage />
    </RequirePermission>
  );
}
