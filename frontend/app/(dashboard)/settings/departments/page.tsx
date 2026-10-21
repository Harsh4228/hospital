import type { Metadata } from "next";
import { DepartmentsPage } from "@/features/settings";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Departments" };

export default function Page() {
  return (
    <RequirePermission permission="settings.read">
      <DepartmentsPage />
    </RequirePermission>
  );
}
