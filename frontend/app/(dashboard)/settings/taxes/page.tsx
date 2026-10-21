import type { Metadata } from "next";
import { TaxesPage } from "@/features/settings";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Taxes" };

export default function Page() {
  return (
    <RequirePermission permission="settings.read">
      <TaxesPage />
    </RequirePermission>
  );
}
