import type { Metadata } from "next";
import { MyAttendanceCard, MyLeaveCard } from "@/features/hr";
import { PageHeader } from "@/shared/components/page-header";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "My attendance" };

export default function Page() {
  return (
    <RequirePermission permission="hr.attendance.self">
      <PageHeader title="My attendance and leave" description="Check in when you arrive and out when you leave." />
      <MyAttendanceCard />
      <RequirePermission permission="hr.leave.apply" fallback={null}>
        <MyLeaveCard />
      </RequirePermission>
    </RequirePermission>
  );
}
