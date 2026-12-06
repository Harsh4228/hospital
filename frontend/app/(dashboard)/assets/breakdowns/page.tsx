import type { Metadata } from "next";
import { BreakdownsPage } from "@/features/assets";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Breakdowns" };

export default function Page() {
  return (
    <RequirePermission permission="assets.report">
      <BreakdownsPage />
    </RequirePermission>
  );
}
