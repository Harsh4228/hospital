import type { Metadata } from "next";
import { AnnouncementsPage } from "@/features/sysadmin";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Announcements" };

export default function Page() {
  return (
    <RequirePermission permission="sysadmin.announcements.manage">
      <AnnouncementsPage />
    </RequirePermission>
  );
}
