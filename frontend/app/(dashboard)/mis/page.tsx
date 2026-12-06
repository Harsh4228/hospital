import type { Metadata } from "next";
import { MisDashboardPage } from "@/features/mis";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "MIS dashboard" };

export default function Page() {
  return (
    <RequirePermission permission="mis.read">
      <MisDashboardPage />
    </RequirePermission>
  );
}
