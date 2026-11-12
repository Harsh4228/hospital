import type { Metadata } from "next";
import { AdmissionListPage } from "@/features/ipd";
import { RequirePermission } from "@/shared/components/require-permission";

export const metadata: Metadata = { title: "Inpatients" };

export default function Page() {
  return (
    <RequirePermission permission="ipd.read">
      <AdmissionListPage />
    </RequirePermission>
  );
}
