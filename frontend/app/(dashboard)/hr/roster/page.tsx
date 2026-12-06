import type { Metadata } from "next";
import { RosterPage } from "@/features/hr";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Duty roster" };

export default function Page() {
  return (
    <RequirePermission permission="hr.read">
      <RosterPage />
    </RequirePermission>
  );
}
