import type { Metadata } from "next";
import { PayrollPage } from "@/features/hr";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Payroll" };

export default function Page() {
  return (
    <RequirePermission permission="hr.payroll.read">
      <PayrollPage />
    </RequirePermission>
  );
}
