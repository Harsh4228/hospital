import type { Metadata } from "next";
import { TariffsPage } from "@/features/billing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Tariffs" };

export default function Page() {
  return (
    <RequirePermission permission="billing.read">
      <TariffsPage />
    </RequirePermission>
  );
}
