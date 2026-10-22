import type { Metadata } from "next";
import { StaffPage } from "@/features/staff";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Staff" };

export default function Page() {
  return (
    <RequirePermission permission="staff.read">
      <StaffPage />
    </RequirePermission>
  );
}
