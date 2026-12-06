import type { Metadata } from "next";
import { MaintenanceDuePage } from "@/features/assets";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Maintenance due" };

export default function Page() {
  return (
    <RequirePermission permission="assets.read">
      <MaintenanceDuePage />
    </RequirePermission>
  );
}
