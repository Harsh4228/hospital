import type { Metadata } from "next";
import { OtSchedulePage } from "@/features/ot";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Theatre schedule" };

export default function Page() {
  return (
    <RequirePermission permission="ot.read">
      <OtSchedulePage />
    </RequirePermission>
  );
}
