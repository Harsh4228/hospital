import type { Metadata } from "next";
import { WardHandoverPage } from "@/features/nursing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Intake and output" };

// Choose a ward, then a patient, to open their intake/output chart.
export default function Page() {
  return (
    <RequirePermission permission="nursing.read">
      <WardHandoverPage mode="intake-output" />
    </RequirePermission>
  );
}
