import type { Metadata } from "next";
import { NurseTasksPage } from "@/features/emergency";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Nurse tasks" };

export default function Page() {
  return (
    <RequirePermission permission="nursing.tasks.read">
      <NurseTasksPage />
    </RequirePermission>
  );
}
