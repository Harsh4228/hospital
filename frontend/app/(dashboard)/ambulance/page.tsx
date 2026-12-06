import type { Metadata } from "next";
import { AmbulanceBoardPage } from "@/features/ambulance";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Ambulance board" };

export default function Page() {
  return (
    <RequirePermission permission="ambulance.read">
      <AmbulanceBoardPage />
    </RequirePermission>
  );
}
