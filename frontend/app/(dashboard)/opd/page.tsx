import type { Metadata } from "next";
import { OpdVisitsPage } from "@/features/opd";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "OPD visits" };

export default function Page() {
  return (
    <RequirePermission permission="opd.visits.list">
      <OpdVisitsPage />
    </RequirePermission>
  );
}

