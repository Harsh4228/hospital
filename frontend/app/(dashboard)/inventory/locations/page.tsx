import type { Metadata } from "next";
import { LocationsPage } from "@/features/inventory";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Storage locations" };

export default function Page() {
  return (
    <RequirePermission permission="inventory.read">
      <LocationsPage />
    </RequirePermission>
  );
}
