import type { Metadata } from "next";
import { DiseaseStatsPage } from "@/features/mis";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Disease statistics" };

export default function Page() {
  return (
    <RequirePermission permission="mis.read">
      <DiseaseStatsPage />
    </RequirePermission>
  );
}
