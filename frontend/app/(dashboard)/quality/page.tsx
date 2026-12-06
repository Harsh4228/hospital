import type { Metadata } from "next";
import { QualityDashboardPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Quality overview" };

export default function Page() {
  return (
    <RequirePermission permission="quality.read">
      <QualityDashboardPage />
    </RequirePermission>
  );
}
