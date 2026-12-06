import type { Metadata } from "next";
import { IndicatorsPage } from "@/features/quality";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Quality indicators" };

export default function Page() {
  return (
    <RequirePermission permission="quality.read">
      <IndicatorsPage />
    </RequirePermission>
  );
}
