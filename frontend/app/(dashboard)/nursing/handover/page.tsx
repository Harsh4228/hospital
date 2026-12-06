import type { Metadata } from "next";
import { WardHandoverPage } from "@/features/nursing";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Shift handover" };

export default function Page() {
  return (
    <RequirePermission permission="nursing.read">
      <WardHandoverPage mode="handover" />
    </RequirePermission>
  );
}
