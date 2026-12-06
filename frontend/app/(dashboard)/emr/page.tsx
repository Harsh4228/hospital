import type { Metadata } from "next";
import { RequirePermission } from "@/shared/components/require-permission";
import { EmrPatientFinder } from "./patient-finder";

export const metadata: Metadata = { title: "Clinical summary" };

export default function Page() {
  return (
    <RequirePermission permission="emr.read">
      <EmrPatientFinder />
    </RequirePermission>
  );
}
