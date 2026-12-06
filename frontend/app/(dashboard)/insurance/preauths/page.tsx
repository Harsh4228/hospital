import type { Metadata } from "next";
import { PreauthsPage } from "@/features/insurance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Pre-authorisations" };

export default function Page() {
  return (
    <RequirePermission permission="insurance.read">
      <PreauthsPage />
    </RequirePermission>
  );
}
