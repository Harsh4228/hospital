import type { Metadata } from "next";
import { MlcRegisterPage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "MLC register" };

export default function Page() {
  return (
    <RequirePermission permission="emergency.mlc.read">
      <MlcRegisterPage />
    </RequirePermission>
  );
}
