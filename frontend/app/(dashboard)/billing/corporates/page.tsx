import type { Metadata } from "next";
import { CorporatesPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Corporate clients" };

export default function Page() {
  return (
    <RequirePermission permission="billing.read">
      <CorporatesPage />
    </RequirePermission>
  );
}
