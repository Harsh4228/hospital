import type { Metadata } from "next";
import { RegisterEmergencyPage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Register emergency patient" };

export default function Page() {
  return (
    <RequirePermission permission="emergency.register">
      <RegisterEmergencyPage />
    </RequirePermission>
  );
}
