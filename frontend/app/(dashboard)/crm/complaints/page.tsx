import type { Metadata } from "next";
import { ComplaintsPage } from "@/features/crm";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Complaints and feedback" };

export default function Page() {
  return (
    <RequirePermission permission="crm.read">
      <ComplaintsPage />
    </RequirePermission>
  );
}
