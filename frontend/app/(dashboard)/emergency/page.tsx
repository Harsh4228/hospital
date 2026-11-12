import type { Metadata } from "next";
import { EmergencyBoardPage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Emergency" };

export default function Page() {
  return (
    <RequirePermission permission="emergency.read">
      <EmergencyBoardPage />
    </RequirePermission>
  );
}
