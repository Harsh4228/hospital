import type { Metadata } from "next";
import { LeavePage } from "@/features/hr";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Leave" };

export default function Page() {
  return (
    <RequirePermission permission="hr.read">
      <LeavePage />
    </RequirePermission>
  );
}
