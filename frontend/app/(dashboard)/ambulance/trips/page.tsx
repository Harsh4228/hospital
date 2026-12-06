import type { Metadata } from "next";
import { AmbulanceTripsPage } from "@/features/ambulance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Ambulance trips" };

export default function Page() {
  return (
    <RequirePermission permission="ambulance.read">
      <AmbulanceTripsPage />
    </RequirePermission>
  );
}
