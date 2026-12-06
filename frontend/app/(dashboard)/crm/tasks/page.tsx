import type { Metadata } from "next";
import { TasksPage } from "@/features/crm";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Follow-ups" };

export default function Page() {
  return (
    <RequirePermission permission="crm.read">
      <TasksPage />
    </RequirePermission>
  );
}
