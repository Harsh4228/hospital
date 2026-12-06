import type { Metadata } from "next";
import { IncidentsPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Incidents" };

export default function Page() {
  return (
    <RequirePermission permission="quality.read">
      <IncidentsPage />
    </RequirePermission>
  );
}
