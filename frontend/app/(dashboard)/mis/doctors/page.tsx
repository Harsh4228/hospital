import type { Metadata } from "next";
import { DoctorPerformancePage } from "@/features/mis";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Doctor performance" };

export default function Page() {
  return (
    <RequirePermission permission="mis.read">
      <DoctorPerformancePage />
    </RequirePermission>
  );
}
