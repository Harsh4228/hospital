import { SessionGate, UserMenu } from "@/features/auth";
import { NotificationBell } from "@/features/notifications";
import { ActiveAnnouncements } from "@/features/sysadmin";
import { StaffShell } from "@/shared/components/staff-shell";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionGate>
      <StaffShell userMenu={<UserMenu />} notifications={<NotificationBell />}>
        <ActiveAnnouncements />
        {children}
      </StaffShell>
    </SessionGate>
  );
}
