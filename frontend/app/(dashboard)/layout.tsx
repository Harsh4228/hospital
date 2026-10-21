import { SessionGate, UserMenu } from "@/features/auth";
import { StaffShell } from "@/shared/components/staff-shell";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionGate>
      <StaffShell userMenu={<UserMenu />}>{children}</StaffShell>
    </SessionGate>
  );
}
