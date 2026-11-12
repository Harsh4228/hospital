import type { Metadata } from "next";
import { RevenuePage } from "@/features/reports";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Revenue report" };

export default function Page() {
  return (
    <RequirePermission permission="reports.revenue">
      <RevenuePage />
    </RequirePermission>
  );
}
