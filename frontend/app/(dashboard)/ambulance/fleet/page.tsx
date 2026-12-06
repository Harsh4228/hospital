import type { Metadata } from "next";
import { AmbulanceFleetPage } from "@/features/ambulance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Ambulance fleet" };

export default function Page() {
  return (
    <RequirePermission permission="ambulance.read">
      <AmbulanceFleetPage />
    </RequirePermission>
  );
}
