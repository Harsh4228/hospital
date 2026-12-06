import type { Metadata } from "next";
import { CampaignsPage } from "@/features/crm";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Campaigns" };

export default function Page() {
  return (
    <RequirePermission permission="crm.read">
      <CampaignsPage />
    </RequirePermission>
  );
}
