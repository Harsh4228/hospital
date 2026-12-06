import type { Metadata } from "next";
import { ReportIncidentPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Report incident" };

export default function Page() {
  return (
    <RequirePermission permission="quality.incidents.report">
      <ReportIncidentPage />
    </RequirePermission>
  );
}
