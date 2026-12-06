import type { Metadata } from "next";
import { AuditsPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Audits" };

export default function Page() {
  return (
    <RequirePermission permission="quality.read">
      <AuditsPage />
    </RequirePermission>
  );
}
